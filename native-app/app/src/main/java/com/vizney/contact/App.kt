package com.vizney.contact

import android.app.Application
import com.kakao.sdk.common.KakaoSdk
import com.vizney.contact.data.Auth
import com.vizney.contact.device.ContactsJob
import com.vizney.contact.device.NewContacts
import com.vizney.contact.device.NoteStore

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.KAKAO_NATIVE_APP_KEY.isNotEmpty()) KakaoSdk.init(this, BuildConfig.KAKAO_NATIVE_APP_KEY)
        Auth.init(this)
        // 만남 기록장과 새로 저장한 사람 알아채기
        NoteStore.init(this)
        NewContacts.createChannel(this)
        ContactsJob.schedule(this)
    }
}
