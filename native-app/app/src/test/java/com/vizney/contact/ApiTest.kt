package com.vizney.contact

import com.vizney.contact.data.ApiError
import com.vizney.contact.data.errorText
import com.vizney.contact.data.parseReply
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test

class ApiTest {
    private fun code(status: Int, text: String): String = try {
        parseReply(status, text)
        fail("오류가 나야 한다"); ""
    } catch (e: ApiError) {
        e.code
    }

    @Test fun okReturnsData() {
        val d = parseReply(200, """{"ok":true,"data":{"token":"abc"}}""")
        assertEquals("abc", d.jsonObject["token"]!!.jsonPrimitive.content)
    }

    @Test fun errorCodeDropsDetail() {
        assertEquals("bad_request", code(200, """{"ok":false,"error":"bad_request:fn"}"""))
    }

    @Test fun brokenReplies() {
        assertEquals("server_error", code(200, "<html>"))
        assertEquals("server_error", code(500, """{"ok":true}"""))
        assertEquals("too_many_requests", code(429, ""))
    }

    @Test fun everyCodeHasKoreanText() {
        assertEquals("전화번호를 확인해 주세요.", errorText("bad_phone"))
        assertEquals(errorText("server_error"), errorText("no_such_code"))
    }
}
