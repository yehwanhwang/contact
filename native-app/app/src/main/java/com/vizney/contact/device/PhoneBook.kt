package com.vizney.contact.device

import android.Manifest
import android.app.Activity
import android.content.ContentProviderOperation
import android.content.ContentUris
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Organization
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.Contacts
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.vizney.contact.data.ContactEntry
import com.vizney.contact.data.ContactRef
import com.vizney.contact.data.OrgEntry
import com.vizney.contact.data.Person
import com.vizney.contact.data.PhoneEntry
import com.vizney.contact.data.buildPeople
import com.vizney.contact.data.sortPeople
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate

// 폰 연락처 읽기 (사람 탭).
// 연락처 앱이 되어 READ_CONTACTS·WRITE_CONTACTS 를 받는다(2026-12-18 결정). 회사 칸 쓰기는 만남 기록(작업 2), 이름 정돈은 작업 3.
// 읽은 연락처는 폰 안에서만 쓰고 서버로 보내지 않는다. 서버에는 비상연락망(비상 탭)만 간다.

object PhoneBook {
    /** 함께 묻는 권한. 안드로이드는 둘을 한 번에 '연락처' 하나로 묻는다 */
    val permissions = arrayOf(Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS)

    fun granted(context: Context): Boolean =
        permissions.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }

    /** 폰 연락처 전체를 가나다순 사람 목록으로. 권한이 없으면 빈 목록. 메인 스레드에서 부르지 않는다 */
    fun read(context: Context): List<Person> {
        if (!granted(context)) return emptyList()
        val resolver = context.contentResolver
        val contacts = buildList {
            resolver.query(
                Contacts.CONTENT_URI,
                arrayOf(Contacts._ID, Contacts.LOOKUP_KEY, Contacts.DISPLAY_NAME_PRIMARY, Contacts.STARRED),
                null, null, null,
            )?.use { c ->
                while (c.moveToNext()) add(ContactEntry(c.getLong(0), c.getString(1).orEmpty(), c.getString(2), c.getInt(3) == 1))
            }
        }
        val phones = mutableListOf<PhoneEntry>()
        val orgs = mutableListOf<OrgEntry>()
        resolver.query(
            Data.CONTENT_URI,
            arrayOf(Data.CONTACT_ID, Data.MIMETYPE, Data.DATA1, Data.DATA2, Data.DATA3, Data.DATA4, Data.IS_SUPER_PRIMARY),
            "${Data.MIMETYPE} IN (?, ?)",
            arrayOf(Phone.CONTENT_ITEM_TYPE, Organization.CONTENT_ITEM_TYPE),
            null,
        )?.use { c ->
            while (c.moveToNext()) {
                val id = c.getLong(0)
                when (c.getString(1)) {
                    // Phone: NUMBER=DATA1, TYPE=DATA2, LABEL=DATA3
                    Phone.CONTENT_ITEM_TYPE -> phones += PhoneEntry(id, c.getString(2), c.getInt(3), c.getString(4), c.getInt(6) == 1)
                    // Organization: COMPANY=DATA1, TITLE=DATA4
                    Organization.CONTENT_ITEM_TYPE -> orgs += OrgEntry(id, c.getString(2), c.getString(5))
                }
            }
        }
        return sortPeople(buildPeople(contacts, phones, orgs))
    }

    /** 새로 저장한 사람을 찾으려고 훑는 가벼운 목록(id, lookupKey, 이름). 권한이 없으면 빈 목록 */
    fun refs(context: Context): List<ContactRef> {
        if (!granted(context)) return emptyList()
        return buildList {
            context.contentResolver.query(
                Contacts.CONTENT_URI, arrayOf(Contacts._ID, Contacts.LOOKUP_KEY, Contacts.DISPLAY_NAME_PRIMARY), null, null, null,
            )?.use { c -> while (c.moveToNext()) add(ContactRef(c.getLong(0), c.getString(1).orEmpty(), c.getString(2))) }
        }
    }

    /**
     * 폰 연락처의 회사 칸(소속·직함)을 쓴다. 다른 앱(전화가 올 때, 카카오톡)에서도 보이게 하려고 이 앱 기록이 아니라 폰 연락처에 둔다.
     *  - 회사 칸이 이미 있으면 모두 같은 값으로 고친다(계정마다 겹쳐 있을 때 어긋나지 않게). 둘 다 비우면 회사 칸을 지운다.
     *  - 없으면 그 사람의 첫 원본 연락처(계정)에 새로 넣는다.
     * 메인 스레드에서 부르지 않는다. 바꾸지 못하면 false.
     */
    fun writeOrg(context: Context, contactId: Long, org: String?, title: String?): Boolean {
        if (!granted(context)) return false
        val company = org?.trim().orEmpty()
        val job = title?.trim().orEmpty()
        val resolver = context.contentResolver
        val rows = buildList {
            resolver.query(
                Data.CONTENT_URI, arrayOf(Data._ID),
                "${Data.CONTACT_ID} = ? AND ${Data.MIMETYPE} = ?", arrayOf(contactId.toString(), Organization.CONTENT_ITEM_TYPE), null,
            )?.use { c -> while (c.moveToNext()) add(c.getLong(0)) }
        }
        val ops = ArrayList<ContentProviderOperation>()
        if (rows.isNotEmpty()) {
            rows.forEach { id ->
                val row = ContentUris.withAppendedId(Data.CONTENT_URI, id)
                ops += if (company.isEmpty() && job.isEmpty()) ContentProviderOperation.newDelete(row).build()
                else ContentProviderOperation.newUpdate(row)
                    .withValue(Organization.COMPANY, company.ifEmpty { null })
                    .withValue(Organization.TITLE, job.ifEmpty { null })
                    .build()
            }
        } else {
            if (company.isEmpty() && job.isEmpty()) return true
            val raw = resolver.query(
                RawContacts.CONTENT_URI, arrayOf(RawContacts._ID),
                "${RawContacts.CONTACT_ID} = ? AND ${RawContacts.DELETED} = 0", arrayOf(contactId.toString()), null,
            )?.use { c -> if (c.moveToFirst()) c.getLong(0) else null } ?: return false
            ops += ContentProviderOperation.newInsert(Data.CONTENT_URI)
                .withValue(Data.RAW_CONTACT_ID, raw)
                .withValue(Data.MIMETYPE, Organization.CONTENT_ITEM_TYPE)
                .withValue(Organization.COMPANY, company.ifEmpty { null })
                .withValue(Organization.TITLE, job.ifEmpty { null })
                .build()
        }
        return try {
            resolver.applyBatch(ContactsContract.AUTHORITY, ops)
            true
        } catch (e: Exception) {
            false
        }
    }

    /** 폰 연락처가 바뀔 때마다 하나씩(다른 앱에서 저장·고침, 계정 동기화). 몰려오면 하나로 합친다 */
    fun changes(context: Context): Flow<Unit> = callbackFlow {
        val observer = object : ContentObserver(Handler(Looper.getMainLooper())) {
            override fun onChange(selfChange: Boolean) {
                trySend(Unit)
            }
        }
        context.contentResolver.registerContentObserver(ContactsContract.AUTHORITY_URI, true, observer)
        awaitClose { context.contentResolver.unregisterContentObserver(observer) }
    }.conflate()

    /** 폰의 연락처 앱에서 그 사람을 연다(고치기·지우기는 거기서) */
    fun viewIntent(person: Person): Intent =
        Intent(
            Intent.ACTION_VIEW,
            if (person.lookupKey.isEmpty()) ContentUris.withAppendedId(Contacts.CONTENT_URI, person.id)
            else Contacts.getLookupUri(person.id, person.lookupKey),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /** 앱 정보 화면(권한을 다시 켜는 곳) */
    fun settingsIntent(context: Context): Intent =
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
}

/** Compose 의 LocalContext 에서 액티비티를 찾는다 */
fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) {
        if (c is Activity) return c
        c = c.baseContext
    }
    return null
}
