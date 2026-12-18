package com.vizney.contact

import com.vizney.contact.data.BulkNew
import com.vizney.contact.data.ContactRef
import com.vizney.contact.data.DefaultGroups
import com.vizney.contact.data.Note
import com.vizney.contact.data.NoteBook
import com.vizney.contact.data.Person
import com.vizney.contact.data.PhoneLine
import com.vizney.contact.data.decodeBook
import com.vizney.contact.data.encodeBook
import com.vizney.contact.data.longDate
import com.vizney.contact.data.orgSuggestions
import com.vizney.contact.data.scanContacts
import com.vizney.contact.data.searchPeople
import com.vizney.contact.data.subLineOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class NotesTest {
    private val before = listOf(ContactRef(1, "a", "김철수"), ContactRef(2, "b", "박영희"))
    private val first = scanContacts(NoteBook(), before, "2026-12-01").book

    @Test fun firstScanRemembersEveryoneWithoutNotifying() {
        val s = scanContacts(NoteBook(), before, "2026-12-01")
        assertEquals("2026-12-01", s.book.baselineOn)
        assertEquals(listOf(1L, 2L), s.book.known.map { it.id })
        assertTrue(s.fresh.isEmpty())
        assertTrue(s.book.notes.isEmpty())
        // 이름은 기록장에 남기지 않는다(알림에 쓸 새 사람만)
        assertTrue(s.book.known.all { it.name == null })
    }

    @Test fun newContactGetsSavedDateAndIsWaiting() {
        val s = scanContacts(first, before + ContactRef(3, "c", " 윤서진 "), "2026-12-18")
        assertEquals(1, s.fresh.size)
        val n = s.fresh.single()
        assertEquals(3L, n.contactId)
        assertEquals("2026-12-18", n.savedOn)
        assertEquals("윤서진", n.name)
        assertTrue(n.waiting)
        assertEquals(n, s.book.noteFor(3, "c"))
        // 다시 훑어도 또 알리지 않는다
        assertTrue(scanContacts(s.book, before + ContactRef(3, "c"), "2026-12-18").fresh.isEmpty())
    }

    @Test fun keyOrIdChangeIsSamePerson() {
        // 동기화로 lookupKey 가 바뀌어도, 합치기로 id 가 바뀌어도 새 사람이 아니다
        val synced = listOf(ContactRef(1, "a-synced"), ContactRef(20, "b"))
        val s = scanContacts(first, synced, "2026-12-18")
        assertTrue(s.fresh.isEmpty())
        assertEquals(synced, s.book.known)
    }

    @Test fun notesFollowTheirContact() {
        val book = first.withNote(1, "a") { it.copy(group = "회사") }
        val s = scanContacts(book, listOf(ContactRef(1, "a2"), ContactRef(22, "b")), "2026-12-18")
        assertEquals("회사", s.book.noteFor(1, "a2")?.group)
        assertEquals("a2", s.book.notes.single().lookupKey)
    }

    @Test fun manyAtOnceIsASyncNotNewPeople() {
        val many = (10L until 10L + BulkNew + 1).map { ContactRef(it, "k$it", "사람$it") }
        val s = scanContacts(first, before + many, "2026-12-18")
        assertTrue(s.fresh.isEmpty())
        assertTrue(s.book.notes.isEmpty())
        assertEquals(before.size + many.size, s.book.known.size)
        // 그 정도까지는 알린다
        val few = (10L until 10L + BulkNew).map { ContactRef(it, "k$it", "사람$it") }
        assertEquals(BulkNew, scanContacts(first, before + few, "2026-12-18").fresh.size)
    }

    @Test fun emptyReadChangesNothing() {
        val s = scanContacts(first, emptyList(), "2026-12-18")
        assertEquals(first, s.book)
    }

    @Test fun deletedContactKeepsNote() {
        val book = scanContacts(first, before + ContactRef(3, "c", "윤서진"), "2026-12-18").book.withNote(3, "c") { it.copy(group = "친구") }
        val s = scanContacts(book, before, "2026-12-19")
        assertEquals("친구", s.book.noteFor(3, "c")?.group)
        assertEquals(2, s.book.known.size)
    }

    @Test fun waitingEndsWhenSomethingIsLeftOrLater() {
        val n = Note(3, "c", savedOn = "2026-12-18")
        assertTrue(n.waiting)
        assertTrue(!n.copy(group = "회사").waiting)
        assertTrue(!n.copy(place = "결혼식").waiting)
        assertTrue(!n.copy(later = true).waiting)
        // 앱을 깔기 전부터 있던 사람은 기다리는 사람이 아니다
        assertTrue(!Note(1, "a").waiting)
    }

    @Test fun groupsAddOnceAfterDefaults() {
        val b = NoteBook().withGroup(" 성당 ").withGroup("성당").withGroup("회사").withGroup("")
        assertEquals(DefaultGroups + "성당", b.allGroups)
    }

    @Test fun recentPlacesNewestFirstNoRepeats() {
        val b = NoteBook(notes = listOf(Note(1, place = "지수 결혼식"), Note(2, place = "12월 세미나"), Note(3, place = "지수 결혼식"), Note(4, place = " ")))
        assertEquals(listOf("지수 결혼식", "12월 세미나"), b.recentPlaces())
    }

    @Test fun subLineOrgThenContextThenPhone() {
        val phone = listOf(PhoneLine("01012345678", "휴대전화"))
        val note = Note(1, group = "거래처", place = "12월 세미나")
        assertEquals("ABC전자 · 과장", subLineOf(Person(1, "", "김철수", phone, org = "ABC전자", title = "과장"), note))
        assertEquals("거래처 · 12월 세미나", subLineOf(Person(1, "", "김철수", phone), note))
        assertEquals("010-1234-5678", subLineOf(Person(1, "", "김철수", phone), null))
        assertNull(subLineOf(Person(1, "", "김철수"), null))
    }

    @Test fun searchFindsGroupPlaceMemo() {
        val people = listOf(Person(1, "", "김철수"), Person(2, "", "박영희"))
        val notes = mapOf(1L to Note(1, group = "회사", place = "지수 결혼식", memo = "골프 좋아함"))
        val noteOf: (Person) -> Note? = { notes[it.id] }
        assertEquals(listOf("김철수"), searchPeople(people, "결혼식", noteOf).map { it.name })
        assertEquals(listOf("김철수"), searchPeople(people, "골프", noteOf).map { it.name })
        assertTrue(searchPeople(people, "결혼식").isEmpty())
    }

    @Test fun orgHintsMostUsedFirst() {
        val people = listOf("ABC전자", "ABC전자", "테니스 동호회", "abc물산", null).mapIndexed { i, o -> Person(i.toLong(), "", "사람$i", org = o) }
        assertEquals(listOf("ABC전자", "abc물산", "테니스 동호회"), orgSuggestions(people, ""))
        assertEquals(listOf("ABC전자", "abc물산"), orgSuggestions(people, "ab"))
        // 이미 똑같이 적었으면 보이지 않는다
        assertTrue(orgSuggestions(people, "ABC 전자").isEmpty())
    }

    @Test fun longDateReads() {
        assertEquals("2026년 12월 8일", longDate("2026-12-08"))
        assertEquals("어제", longDate("어제"))
    }

    @Test fun bookSurvivesFileRoundTrip() {
        val book = scanContacts(first, before + ContactRef(3, "c", "윤서진"), "2026-12-18").book
            .withNote(3, "c") { it.copy(group = "친구", memo = "딸 둘") }.withGroup("성당").copy(askedNotify = true)
        assertEquals(book, decodeBook(encodeBook(book)))
        // 모르는 칸이 있어도(새 판에서 더한 것) 읽는다. 깨진 파일은 null
        assertEquals(NoteBook(baselineOn = "2026-12-01"), decodeBook("""{"baselineOn":"2026-12-01","future":1}"""))
        assertNull(decodeBook("{not json"))
    }

    @Test fun backupCarriesOnlyNotes() {
        // 자동 백업에는 만남 기록장만. 로그인 토큰(shared_prefs)은 새 폰으로 넘기지 않는다
        val manifest = File("src/main/AndroidManifest.xml").readText()
        assertTrue(manifest.contains("android:allowBackup=\"true\""))
        for (name in listOf("backup_rules.xml", "backup_rules_old.xml")) {
            val rules = File("src/main/res/xml/$name").readText().replace(Regex("<!--[\\s\\S]*?-->"), "")
            assertTrue(name, rules.contains("path=\"notes.json\""))
            assertTrue(name, !rules.contains("sharedpref"))
        }
    }
}
