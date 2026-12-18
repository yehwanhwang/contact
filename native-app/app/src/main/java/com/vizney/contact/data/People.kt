package com.vizney.contact.data

import java.text.Collator
import java.util.Locale

// 사람 탭의 연락처 목록: 폰 연락처에서 읽은 줄을 사람으로 묶고, 가나다순으로 늘어놓고, 찾는다.
// 안드로이드에 기대지 않아 단위 테스트로 잰다(PeopleTest). 폰에서 읽는 일은 device/PhoneBook.kt.

/** 전화번호 한 줄. number 는 폰 연락처에 적힌 그대로, label 은 '휴대전화'·'집' 같은 종류 */
data class PhoneLine(val number: String, val label: String) {
    /** 저장 형식(숫자만). 전화번호로 볼 수 없는 것(114, *123 등)은 적힌 그대로 */
    val stored: String get() = normalizePhone(number).ifEmpty { number.trim() }

    /** 보이는 표기 */
    val shown: String get() = formatPhone(stored)

    /** 찾기에 쓰는 숫자만 */
    val digits: String get() = number.filter { it in '0'..'9' }
}

/**
 * 폰 연락처의 한 사람. 이름과 번호, 회사 칸(소속·직함)은 폰 연락처에 있는 그대로다.
 * 그룹·만난 곳·저장한 날 같은 이 앱의 기록은 폰 안 기록장(Notes.kt 의 NoteBook)에 따로 둔다.
 */
data class Person(
    val id: Long,
    val lookupKey: String,
    val name: String,
    val phones: List<PhoneLine> = emptyList(),
    val org: String? = null,
    val title: String? = null,
    val starred: Boolean = false,
) {
    /** 이름 아래 한 줄: 소속 · 직함. 둘 다 없으면 첫 번호. 그것도 없으면 null */
    val subLine: String?
        get() = listOfNotNull(org?.trim()?.ifEmpty { null }, title?.trim()?.ifEmpty { null }).joinToString(" · ").ifEmpty { null }
            ?: phones.firstOrNull()?.shown
}

// ── 폰 연락처에서 읽은 줄을 사람으로 묶기 ──────────────────────────────────────

/** 연락처(Contacts 표)의 한 줄 */
data class ContactEntry(val id: Long, val lookupKey: String, val name: String?, val starred: Boolean)

/** 전화번호(Data 표, Phone 종류)의 한 줄 */
data class PhoneEntry(val contactId: Long, val number: String?, val type: Int, val customLabel: String?, val primary: Boolean = false)

/** 회사(Data 표, Organization 종류)의 한 줄 */
data class OrgEntry(val contactId: Long, val company: String?, val title: String?)

/**
 * 표 세 개를 사람 목록으로 묶는다.
 *  - 같은 사람에게 같은 번호가 여러 계정(구글, 삼성 등)으로 겹쳐 있으면 하나만 둔다. 기본 번호가 맨 앞.
 *  - 이름이 없으면 첫 번호를 이름 자리에 둔다. 이름도 번호도 없으면 뺀다.
 *  - 회사 칸이 여러 개면 처음 것을 쓴다.
 */
fun buildPeople(contacts: List<ContactEntry>, phones: List<PhoneEntry>, orgs: List<OrgEntry>): List<Person> {
    val phonesOf = phones.groupBy { it.contactId }
    val orgOf = orgs.filter { !it.company.isNullOrBlank() || !it.title.isNullOrBlank() }.groupBy { it.contactId }
    return contacts.mapNotNull { c ->
        val lines = phonesOf[c.id].orEmpty()
            .filter { !it.number.isNullOrBlank() }
            .sortedByDescending { it.primary }
            .map { PhoneLine(it.number!!.trim(), phoneLabel(it.type, it.customLabel)) }
            .distinctBy { it.stored.filter { ch -> ch in '0'..'9' || ch == '+' }.ifEmpty { it.number } }
        val name = c.name?.trim()?.ifEmpty { null } ?: lines.firstOrNull()?.shown ?: return@mapNotNull null
        val org = orgOf[c.id]?.firstOrNull()
        Person(
            id = c.id, lookupKey = c.lookupKey, name = name, phones = lines,
            org = org?.company?.trim()?.ifEmpty { null }, title = org?.title?.trim()?.ifEmpty { null },
            starred = c.starred,
        )
    }
}

/** 전화번호 종류(ContactsContract.CommonDataKinds.Phone.TYPE_*) → 화면 글 */
fun phoneLabel(type: Int, custom: String?): String = when (type) {
    0 -> custom?.trim()?.ifEmpty { null } ?: "전화" // TYPE_CUSTOM: 사람이 지은 이름
    1 -> "집"
    2 -> "휴대전화"
    3 -> "회사"
    4 -> "회사 팩스"
    5 -> "집 팩스"
    6 -> "호출기"
    12 -> "대표 번호"
    17 -> "회사 휴대전화"
    else -> "전화"
}

// ── 가나다순과 첫 글자 묶음 ──────────────────────────────────────────────────

private const val CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"

/** 쌍자음은 묶음 머리에서 홑자음으로 모은다(연락처 앱들과 같다) */
private val MERGE = mapOf('ㄲ' to 'ㄱ', 'ㄸ' to 'ㄷ', 'ㅃ' to 'ㅂ', 'ㅆ' to 'ㅅ', 'ㅉ' to 'ㅈ')

private fun isSyllable(c: Char) = c in '가'..'힣'
private fun isJamoConsonant(c: Char) = c in 'ㄱ'..'ㅎ'

/** 한글 글자의 첫소리(초성). 한글 글자가 아니면 null */
fun choseong(c: Char): Char? = if (isSyllable(c)) CHO[(c - '가') / 588] else null

/** 목록 묶음 머리: 한글은 ㄱ~ㅎ, 영문은 A~Z, 나머지(숫자, 그림 글자)는 # */
fun indexKey(name: String): String {
    val c = name.trimStart().firstOrNull() ?: return "#"
    choseong(c)?.let { return (MERGE[it] ?: it).toString() }
    if (isJamoConsonant(c)) return (MERGE[c] ?: c).toString()
    if (c in 'a'..'z' || c in 'A'..'Z') return c.uppercaseChar().toString()
    return "#"
}

/** 한글 → 영문 → 나머지 차례. 같은 묶음 안에서는 한국어 사전 순서 */
private fun rank(name: String): Int {
    val c = name.trimStart().firstOrNull() ?: return 2
    return when {
        isSyllable(c) || isJamoConsonant(c) -> 0
        c in 'a'..'z' || c in 'A'..'Z' -> 1
        else -> 2
    }
}

private val korean: Collator = Collator.getInstance(Locale.KOREAN)

fun sortPeople(people: List<Person>): List<Person> =
    people.sortedWith(compareBy<Person> { rank(it.name) }.thenComparator { a, b -> korean.compare(a.name.trim(), b.name.trim()) }.thenBy { it.id })

/** 묶음 머리와 그 사람들. people 은 sortPeople 을 거친 차례여야 한다 */
fun sectionsOf(people: List<Person>): List<Pair<String, List<Person>>> =
    people.groupBy { indexKey(it.name) }.toList()

// ── 찾기 ─────────────────────────────────────────────────────────────────────

/**
 * 찾기. 띄어쓰기는 무시한다.
 *  - 이름: 그대로('철수'), 초성('ㄱㅊㅅ'), 섞어서('김ㅊ') 모두 된다.
 *  - 소속·직함: 글자가 들어 있으면('abc' 는 'ABC전자'도 찾는다).
 *  - 번호: 숫자를 세 개 이상 적으면 번호 가운데 어디든('5678', '010-1234').
 *  - 만남 기록: noteOf 를 주면 그룹·만난 곳·메모에 글자가 들어 있어도 찾는다('회사', '결혼식').
 */
fun searchPeople(people: List<Person>, query: String, noteOf: ((Person) -> Note?)? = null): List<Person> {
    val q = query.filterNot { it.isWhitespace() }.lowercase()
    if (q.isEmpty()) return people
    val digits = q.filter { it in '0'..'9' }
    val numberQuery = digits.length >= 3 && q.all { it in '0'..'9' || it == '-' || it == '+' }
    return people.filter { p ->
        if (numberQuery) p.phones.any { it.digits.contains(digits) } || matchesName(p.name, q)
        else matchesName(p.name, q) || (listOfNotNull(p.org, p.title) + noteOf?.invoke(p).let { n -> listOfNotNull(n?.group, n?.place, n?.memo) })
            .any { it.filterNot(Char::isWhitespace).lowercase().contains(q) }
    }
}

/** 이름 가운데 어디서든 q 가 이어서 맞으면 true. q 의 자음 글자(ㄱ~ㅎ)는 이름 글자의 초성과 맞춘다 */
fun matchesName(name: String, q: String): Boolean {
    val n = name.filterNot { it.isWhitespace() }.lowercase()
    if (q.length > n.length) return false
    for (start in 0..n.length - q.length) {
        var ok = true
        for (i in q.indices) {
            val qc = q[i]
            val nc = n[start + i]
            val same = qc == nc || (isJamoConsonant(qc) && choseong(nc) == qc)
            if (!same) { ok = false; break }
        }
        if (ok) return true
    }
    return false
}
