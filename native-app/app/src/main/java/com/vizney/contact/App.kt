package com.vizney.contact

import android.app.Application
import com.kakao.sdk.common.KakaoSdk
import com.vizney.contact.data.Auth

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        if (BuildConfig.KAKAO_NATIVE_APP_KEY.isNotEmpty()) KakaoSdk.init(this, BuildConfig.KAKAO_NATIVE_APP_KEY)
        Auth.init(this)
    }
}
