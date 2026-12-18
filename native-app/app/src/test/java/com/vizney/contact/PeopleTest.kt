package com.vizney.contact

import com.vizney.contact.data.ContactEntry
import com.vizney.contact.data.OrgEntry
import com.vizney.contact.data.Person
import com.vizney.contact.data.PhoneEntry
import com.vizney.contact.data.PhoneLine
import com.vizney.contact.data.buildPeople
import com.vizney.contact.data.indexKey
import com.vizney.contact.data.matchesName
import com.vizney.contact.data.phoneLabel
import com.vizney.contact.data.searchPeople
import com.vizney.contact.data.sectionsOf
import com.vizney.contact.data.sortPeople
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PeopleTest {
    private fun person(id: Long, name: String, phone: String? = null, org: String? = null, title: String? = null) =
        Person(id, "k$id", name, listOfNotNull(phone?.let { PhoneLine(it, "휴대전화") }), org, title)

    private val people = sortPeople(
        listOf(
            person(1, "황예환", "010-1234-5678"),
            person(2, "김철수", "01098765432", org = "ABC전자", title = "과장"),
            person(3, "Daniel", "+1 415 555 0101", org = "Acme"),
            person(4, "까치", "02-555-1234"),
            person(5, "김 순덕", "010-5555-8888", org = "교회"),
            person(6, "철수형 🍺"),
            person(7, "114"),
            person(8, "가나"),
        ),
    )

    @Test fun koreanFirstThenEnglishThenOthers() {
        assertEquals(listOf("가나", "김 순덕", "김철수", "까치", "철수형 🍺", "황예환", "Daniel", "114"), people.map { it.name })
    }

    @Test fun sectionHeads() {
        assertEquals("ㄱ", indexKey("까치")) // 쌍자음은 홑자음 묶음으로
        assertEquals("ㅎ", indexKey("황예환"))
        assertEquals("D", indexKey("daniel"))
        assertEquals("#", indexKey("114"))
        assertEquals("#", indexKey("🍺"))
        assertEquals(listOf("ㄱ", "ㅊ", "ㅎ", "D", "#"), sectionsOf(people).map { it.first })
        assertEquals(4, sectionsOf(people).first().second.size)
    }

    private fun find(q: String) = searchPeople(people, q).map { it.name }

    @Test fun searchByName() {
        assertEquals(listOf("김철수", "철수형 🍺"), find("철수"))
        assertEquals(listOf("김 순덕"), find("김순덕")) // 띄어쓰기는 무시
        assertEquals(people.map { it.name }, find("  "))
    }

    @Test fun searchByInitials() {
        assertEquals(listOf("김철수"), find("ㄱㅊㅅ"))
        assertEquals(listOf("김철수"), find("김ㅊ"))
        assertEquals(listOf("까치"), find("ㄲ"))
        assertTrue(matchesName("황예환", "ㅇㅎ"))
        assertFalse(matchesName("황예환", "ㅎㅎㅎㅎ"))
    }

    @Test fun searchByOrgAndTitle() {
        assertEquals(listOf("김철수"), find("abc"))
        assertEquals(listOf("김철수"), find("과장"))
        assertEquals(listOf("김 순덕"), find("교회"))
    }

    @Test fun searchByNumber() {
        assertEquals(listOf("황예환"), find("5678"))
        assertEquals(listOf("황예환"), find("010-1234"))
        assertEquals(listOf("까치"), find("555-1234"))
        assertEquals(listOf("114"), find("114")) // 숫자로 된 이름도 찾는다
        assertTrue(find("12").isEmpty()) // 숫자 두 개는 번호로 찾지 않는다(이름에도 없다)
    }

    @Test fun subLineIsOrgThenPhone() {
        assertEquals("ABC전자 · 과장", people.first { it.id == 2L }.subLine)
        assertEquals("Acme", people.first { it.id == 3L }.subLine)
        assertEquals("010-1234-5678", people.first { it.id == 1L }.subLine)
        assertNull(people.first { it.id == 6L }.subLine)
    }

    @Test fun buildMergesAccountsAndDuplicates() {
        val built = buildPeople(
            contacts = listOf(
                ContactEntry(1, "a", "김철수", starred = true),
                ContactEntry(2, "b", null, starred = false),
                ContactEntry(3, "c", "  ", starred = false),
            ),
            phones = listOf(
                PhoneEntry(1, "010-1234-5678", 2, null),
                PhoneEntry(1, "+82 10-1234-5678", 2, null), // 다른 계정에 같은 번호
                PhoneEntry(1, "02-555-1234", 3, null, primary = true),
                PhoneEntry(2, "01022223333", 0, "본가"),
                PhoneEntry(2, "  ", 2, null),
            ),
            orgs = listOf(OrgEntry(1, " ABC전자 ", "과장"), OrgEntry(1, "다른 곳", null), OrgEntry(2, " ", null)),
        )
        assertEquals(2, built.size) // 이름도 번호도 없는 3번은 뺀다
        val a = built[0]
        assertEquals(listOf("02-555-1234", "010-1234-5678"), a.phones.map { it.shown }) // 기본 번호가 앞, 같은 번호는 하나
        assertEquals(listOf("회사", "휴대전화"), a.phones.map { it.label })
        assertEquals("ABC전자", a.org)
        assertEquals("과장", a.title)
        assertTrue(a.starred)
        val b = built[1]
        assertEquals("010-2222-3333", b.name) // 이름이 없으면 번호
        assertEquals("본가", b.phones.single().label)
        assertNull(b.org)
    }

    @Test fun phoneLabels() {
        assertEquals("휴대전화", phoneLabel(2, null))
        assertEquals("집", phoneLabel(1, null))
        assertEquals("회사", phoneLabel(3, null))
        assertEquals("전화", phoneLabel(0, " "))
        assertEquals("전화", phoneLabel(99, null))
    }

    @Test fun oddNumbersStayAsWritten() {
        assertEquals("114", PhoneLine("114", "전화").shown)
        assertEquals("+14155550101", PhoneLine("+1 415 555 0101", "휴대전화").shown)
        assertEquals("010-1234-5678", PhoneLine("+82 10 1234 5678", "휴대전화").shown)
    }
}
