package com.vizney.contact.device

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.ContactsContract
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.vizney.contact.MainActivity
import com.vizney.contact.R
import com.vizney.contact.data.Note
import com.vizney.contact.data.scanContacts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.LocalDate

/*
 * 새로 저장한 연락처 알아채기 → 알림 → 그룹 칩 한 번 (연락처 앱 작업 2).
 *
 *  - 어느 앱에서 저장하든(전화 앱, 연락처 앱, 카카오톡) 폰 연락처가 바뀌면 안드로이드가 ContactsJob 을 깨운다.
 *    앱이 열려 있을 때는 사람 탭이 바뀐 것을 보고 같은 일을 한다(NewContacts.check). 누가 먼저 하든 한 번만 알린다.
 *  - 새 사람마다 알림 하나: "방금 저장한 김철수 님 / 어디서 만났는지 골라 두세요". 누르면 그 사람의 만남 기록 화면이 열린다.
 *  - 앱을 보고 있을 때는 알리지 않는다(사람 탭 맨 위 '새로 저장한 사람'에 보인다).
 *  - 알림 권한이 없으면 알리지 않고, 사람 탭에서만 보인다.
 */

object NewContacts {
    const val CHANNEL = "new_contact"
    const val EXTRA_ID = "note_contact_id"
    const val EXTRA_KEY = "note_lookup_key"
    private val running = Mutex()

    /** 앱 화면이 보이는 중인가(MainActivity 가 onStart/onStop 에서 고친다) */
    @Volatile var visible = false

    /** 알림이나 다른 곳에서 '이 사람의 만남 기록을 열어라'. 사람 탭이 받아 열고 null 로 돌린다 */
    val openRequest = MutableStateFlow<Pair<Long, String>?>(null)

    /** 연락처를 훑어 새 사람을 기록장에 적고 알린다. 새 사람들을 돌려준다 */
    suspend fun check(context: Context): List<Note> = running.withLock {
        val refs = PhoneBook.refs(context)
        var fresh = emptyList<Note>()
        NoteStore.update { book -> scanContacts(book, refs, LocalDate.now().toString()).also { fresh = it.fresh }.book }
        if (!visible) fresh.forEach { notify(context, it) }
        fresh
    }

    fun createChannel(context: Context) {
        val ch = NotificationChannel(CHANNEL, "새로 저장한 사람", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "연락처를 저장하면 어디서 만났는지 남기라고 알려 드려요."
        }
        context.getSystemService(NotificationManager::class.java)?.createNotificationChannel(ch)
    }

    fun canNotify(context: Context): Boolean =
        (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()

    private fun notificationId(contactId: Long) = (contactId % Int.MAX_VALUE).toInt()

    @SuppressLint("MissingPermission") // canNotify 로 먼저 본다
    private fun notify(context: Context, note: Note) {
        if (!canNotify(context)) return
        val open = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(EXTRA_ID, note.contactId)
            .putExtra(EXTRA_KEY, note.lookupKey)
        val pending = PendingIntent.getActivity(
            context, notificationId(note.contactId), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val who = note.name?.let { "$it 님" } ?: "사람"
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notify)
            .setContentTitle("방금 저장한 $who")
            .setContentText("어디서 만났는지 골라 두세요.")
            .setContentIntent(pending)
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .build()
        try { NotificationManagerCompat.from(context).notify(notificationId(note.contactId), n) } catch (e: SecurityException) { }
    }

    /** 기록을 남겼으면 그 사람의 알림을 걷는다 */
    fun dismiss(context: Context, contactId: Long) {
        NotificationManagerCompat.from(context).cancel(notificationId(contactId))
    }

    /** 알림을 눌러 앱이 열렸을 때 */
    fun handle(intent: Intent?) {
        if (intent == null) return
        val id = intent.getLongExtra(EXTRA_ID, -1L)
        if (id < 0) return
        openRequest.value = id to intent.getStringExtra(EXTRA_KEY).orEmpty()
        intent.removeExtra(EXTRA_ID)
    }
}

/**
 * 폰 연락처가 바뀌면 깨어나는 일. 내용 변화로 깨어나는 일은 한 번 돌면 끝나서, 돌 때마다 다시 걸어 둔다.
 * 다시 켜거나(부팅) 앱을 업데이트하면 ContactsJobBoot 가 다시 건다.
 */
class ContactsJob : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    override fun onStartJob(params: JobParameters): Boolean {
        scope.launch {
            try { NewContacts.check(applicationContext) } catch (e: Exception) { }
            jobFinished(params, false)
            schedule(applicationContext, replace = true)
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        schedule(applicationContext, replace = true)
        return false
    }

    companion object {
        private const val ID = 2012

        /**
         * 연락처가 바뀌면 깨워 달라고 걸어 둔다. 권한이 없으면 걸지 않는다.
         * replace=false 면 이미 걸려 있을 때(돌고 있을 때 포함) 건드리지 않는다. 앱을 열 때는 이것으로 부른다.
         */
        fun schedule(context: Context, replace: Boolean = false) {
            if (!PhoneBook.granted(context)) return
            val js = context.getSystemService(JobScheduler::class.java) ?: return
            if (!replace && js.getPendingJob(ID) != null) return
            val job = JobInfo.Builder(ID, ComponentName(context, ContactsJob::class.java))
                .addTriggerContentUri(JobInfo.TriggerContentUri(ContactsContract.Contacts.CONTENT_URI, JobInfo.TriggerContentUri.FLAG_NOTIFY_FOR_DESCENDANTS))
                // 저장 한 번에 여러 번 바뀌므로 2초 조용해지면, 늦어도 15초 안에 깨운다
                .setTriggerContentUpdateDelay(2_000)
                .setTriggerContentMaxDelay(15_000)
                .build()
            try { js.schedule(job) } catch (e: Exception) { }
        }
    }
}

/** 부팅·앱 업데이트 뒤 ContactsJob 을 다시 건다 */
class ContactsJobBoot : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> ContactsJob.schedule(context)
        }
    }
}
