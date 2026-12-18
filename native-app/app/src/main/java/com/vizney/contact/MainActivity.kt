package com.vizney.contact

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.vizney.contact.device.NewContacts
import com.vizney.contact.ui.AppRoot
import com.vizney.contact.ui.theme.ContactTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // 새로 저장한 사람 알림을 눌러 열렸으면 그 사람의 만남 기록 화면으로
        if (savedInstanceState == null) NewContacts.handle(intent)
        setContent { ContactTheme { AppRoot() } }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        NewContacts.handle(intent)
    }

    override fun onStart() {
        super.onStart()
        NewContacts.visible = true
    }

    override fun onStop() {
        NewContacts.visible = false
        super.onStop()
    }
}
