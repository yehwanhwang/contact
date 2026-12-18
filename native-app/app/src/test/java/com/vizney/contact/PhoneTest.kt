package com.vizney.contact

import com.vizney.contact.data.NameAndPhone
import com.vizney.contact.data.extractContact
import com.vizney.contact.data.formatPhone
import com.vizney.contact.data.formatTyping
import com.vizney.contact.data.normalizePhone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** 웹 tests/unit/phone.test.mjs 와 같은 경우들. 앱과 웹이 같은 저장 형식을 만들어야 서버가 받는다 */
class PhoneTest {
    @Test fun sameStoredForm() {
        for (s in listOf("010-1234-5678", "010 1234 5678", "01012345678", "+82 10-1234-5678", "+82 (0)10 1234 5678", "0082-10-1234-5678", "82 10 1234 5678", " 010.1234.5678 ")) {
            assertEquals(s, "01012345678", normalizePhone(s))
        }
        assertEquals("021234567", normalizePhone("02-123-4567"))
        assertEquals("0311234567", normalizePhone("031) 123-4567"))
        assertEquals("07012345678", normalizePhone("070-1234-5678"))
        assertEquals("05051234567", normalizePhone("0505-123-4567"))
        assertEquals("15881234", normalizePhone("1588-1234"))
        assertEquals("0111234567", normalizePhone("011-123-4567"))
        assertEquals("+14155550132", normalizePhone("+1 (415) 555-0132"))
    }

    @Test fun notPhones() {
        for (s in listOf("", "홍길동", "1234", "010-1234", "999-9999-9999", null, "+12")) assertEquals(s.toString(), "", normalizePhone(s))
    }

    @Test fun serverAcceptsWhatAppStores() {
        // 서버(server/core.js)의 검사식을 그대로 읽어 쓴다
        val src = File("../../server/core.js").readText()
        val pattern = Regex(Regex("var PHONE = /(.+)/;").find(src)!!.groupValues[1])
        for (s in listOf("010-1234-5678", "02-123-4567", "02-1234-5678", "031-123-4567", "070-1234-5678", "0505-123-4567", "1588-1234", "+1 (415) 555-0132", "+44 20 7946 0958")) {
            val v = normalizePhone(s)
            assertTrue(s, v.isNotEmpty() && pattern.matches(v))
        }
    }

    @Test fun pretty() {
        assertEquals("010-1234-5678", formatPhone("01012345678"))
        assertEquals("011-123-4567", formatPhone("0111234567"))
        assertEquals("02-123-4567", formatPhone("021234567"))
        assertEquals("02-1234-5678", formatPhone("0212345678"))
        assertEquals("031-123-4567", formatPhone("0311234567"))
        assertEquals("0505-123-4567", formatPhone("05051234567"))
        assertEquals("1588-1234", formatPhone("15881234"))
        assertEquals("+14155550132", formatPhone("+14155550132"))
        assertEquals("", formatPhone(""))
    }

    @Test fun typing() {
        assertEquals("010-1234", formatTyping("0101234"))
        assertEquals("010-1234-5678", formatTyping("01012345678"))
        assertEquals("02-123-4567", formatTyping("021234567"))
        assertEquals("1588-1234", formatTyping("15881234"))
        assertEquals("+82 10", formatTyping("+82 10"))
    }

    @Test fun pasted() {
        assertEquals(NameAndPhone("홍길동", "01012345678"), extractContact("홍길동 010-1234-5678"))
        assertEquals(NameAndPhone("홍길동", "01012345678"), extractContact("010 1234 5678 홍길동"))
        assertEquals(NameAndPhone("홍길동", "01012345678"), extractContact("홍길동\n휴대전화 010-1234-5678"))
        assertEquals(NameAndPhone("김 영희", "01098765432"), extractContact("이름: 김 영희, 전화: +82 10-9876-5432"))
        assertEquals(NameAndPhone("", "01012345678"), extractContact("01012345678"))
        assertEquals(NameAndPhone("그냥 이름", ""), extractContact("그냥 이름"))
    }
}
