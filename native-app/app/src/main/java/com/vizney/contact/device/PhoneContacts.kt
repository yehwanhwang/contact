package com.vizney.contact.device

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import com.vizney.contact.data.PhonePick
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 폰 연락처에서 한 분 고르기.
// 폰의 연락처 앱이 '전화번호 고르기' 화면을 띄우고, 누른 번호 하나만 앱에 빌려준다(그 줄만 읽을 수 있는 임시 허락).
// 이 길은 연락처 권한이 없어도 된다. 2026-12-18 부터 앱이 연락처 권한을 받으므로(사람 탭, device/PhoneBook.kt)
// 비상 탭을 옮길 때(작업 5) 사람 목록에서 바로 고르는 길로 바꿀 수 있다.
// 웹(크롬 Contact Picker)과 달리 크롬의 '연락처 공유' 두 번째 화면이 없고, 누르면 바로 돌아온다.

/** ACTION_PICK + 전화번호 종류: 사람이 아니라 '번호 한 줄'을 고르게 한다. 번호가 여러 개인 분도 고른 번호가 온다 */
class PickPhoneNumber : ActivityResultContract<Unit, Uri?>() {
    override fun createIntent(context: Context, input: Unit): Intent =
        Intent(Intent.ACTION_PICK).setType(Phone.CONTENT_TYPE)

    override fun parseResult(resultCode: Int, intent: Intent?): Uri? =
        if (resultCode == Activity.RESULT_OK) intent?.data else null
}

/** 빌려받은 한 줄에서 이름과 번호만 읽는다 */
fun readPicked(context: Context, uri: Uri): PhonePick = try {
    context.contentResolver.query(uri, arrayOf(Phone.DISPLAY_NAME, Phone.NUMBER), null, null, null)?.use { c ->
        if (!c.moveToFirst()) PhonePick.Unreadable
        else PhonePick.Picked(name = c.getString(0), number = c.getString(1))
    } ?: PhonePick.Unreadable
} catch (e: SecurityException) {
    PhonePick.Unreadable // 연락처 앱이 읽을 허락을 함께 주지 않았다
} catch (e: IllegalArgumentException) {
    PhonePick.Unreadable // 전화번호 줄이 아닌 주소가 왔다
}

/**
 * 누르면 폰의 연락처 앱을 여는 함수를 돌려준다. 고르고 돌아오면 onResult 가 불린다.
 * 화면이 돌아가거나 앱이 잠시 내려가도 결과는 이어서 온다(rememberLauncherForActivityResult).
 */
@Composable
fun rememberPhonePicker(onResult: (PhonePick) -> Unit): () -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val callback = rememberUpdatedState(onResult)
    val launcher = rememberLauncherForActivityResult(PickPhoneNumber()) { uri ->
        if (uri == null) {
            callback.value(PhonePick.Cancelled)
        } else {
            scope.launch {
                val pick = withContext(Dispatchers.IO) { readPicked(context.applicationContext, uri) }
                callback.value(pick)
            }
        }
    }
    return {
        try {
            launcher.launch(Unit)
        } catch (e: ActivityNotFoundException) {
            callback.value(PhonePick.NoApp)
        }
    }
}
