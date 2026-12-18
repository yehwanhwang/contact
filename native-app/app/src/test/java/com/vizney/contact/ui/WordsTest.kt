package com.vizney.contact.ui

import org.junit.Assert.assertEquals
import org.junit.Test

/** 웹(web/js/ui.js)과 같은 답을 내는지 */
class WordsTest {
    @Test fun initialsUseGivenName() {
        assertEquals("예환", initials("황예환"))
        assertEquals("이솔", initials("이솔"))
        assertEquals("Mo", initials("Mom"))
        assertEquals("영숙", initials("  김영숙 엄마 "))
        assertEquals("?", initials(""))
        assertEquals("?", initials(null))
    }

    @Test fun josaFollowsFinalConsonant() {
        assertEquals("영숙과", josa("영숙", "과/와"))
        assertEquals("할머니를", josa("할머니", "을/를"))
        assertEquals("서울로", josa("서울", "으로/로"))
        assertEquals("Mom와", josa("Mom", "과/와"))
    }
}
