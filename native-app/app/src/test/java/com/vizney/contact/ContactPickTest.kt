package com.vizney.contact

import com.vizney.contact.data.PhonePick
import com.vizney.contact.data.PickOutcome
import com.vizney.contact.data.decidePick
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ContactPickTest {
    private fun tell(o: PickOutcome) = (o as PickOutcome.Tell).text

    @Test fun picksGoStraightIn() {
        assertEquals(PickOutcome.Add("홍길동", "01012345678"), decidePick(PhonePick.Picked(" 홍길동 ", "+82 10-1234-5678"), emptyList(), 0))
    }

    @Test fun noNameUsesNumber() {
        assertEquals(PickOutcome.Add("010-1234-5678", "01012345678"), decidePick(PhonePick.Picked(null, "010-1234-5678"), emptyList(), 0))
    }

    @Test fun backingOutIsQuiet() {
        assertEquals(PickOutcome.Quiet, decidePick(PhonePick.Cancelled, emptyList(), 0))
    }

    @Test fun sameNumberNotTwice() {
        assertEquals("엄마님은 이미 넣은 번호예요.", tell(decidePick(PhonePick.Picked("엄마", "010-1234-5678"), listOf("01012345678"), 1)))
    }

    @Test fun limitIsTwenty() {
        assertTrue(decidePick(PhonePick.Picked("a", "01012345678"), emptyList(), 19) is PickOutcome.Add)
        assertTrue(tell(decidePick(PhonePick.Picked("a", "01012345678"), emptyList(), 20)).startsWith("20명이 다 찼어요"))
    }

    @Test fun badNumbers() {
        assertTrue(tell(decidePick(PhonePick.Picked("a", "1234"), emptyList(), 0)).contains("다른 번호를 골라"))
        assertTrue(tell(decidePick(PhonePick.Picked("a", null), emptyList(), 0)).contains("번호가 없어요"))
    }

    @Test fun noContactsAppOpensManual() {
        val o = decidePick(PhonePick.NoApp, emptyList(), 0) as PickOutcome.Tell
        assertTrue(o.openManual)
        assertFalse((decidePick(PhonePick.Unreadable, emptyList(), 0) as PickOutcome.Tell).openManual)
    }

    @Test fun contactsPermissionsAsDecided() {
        // 2026-12-18 결정: 연락처 앱이 되어 폰 연락처를 읽고(사람 탭) 고친다(이름 정돈). '권한 없이 한 분씩 고르기'는 뒤집었다.
        // 통화 기록은 플레이 정책상 기본 전화 앱만 받을 수 있어 묻지 않는다.
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertTrue(manifest.contains("android.permission.READ_CONTACTS"))
        assertTrue(manifest.contains("android.permission.WRITE_CONTACTS"))
        assertFalse(manifest.contains("READ_CALL_LOG"))
        assertFalse(manifest.contains("WRITE_CALL_LOG"))
    }
}
