package com.vizney.contact.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

// 만남 기록(연락처 앱 작업 2): 폰 연락처 위에 얹는 이 앱의 기록.
//  - 저장한 날은 앱이 새 연락처를 처음 본 날이다. 안드로이드는 연락처를 만든 날을 알려 주지 않아서,
//    앱을 깔기 전부터 있던 연락처는 저장한 날이 비어 있다.
//  - 그룹·만난 곳·메모는 폰 안(files/notes.json)에만 두고 서버로 보내지 않는다. 폰을 바꾸면 안드로이드 자동 백업으로 따라간다.
//  - 소속·직함은 이 기록에 두지 않고 폰 연락처의 회사 칸에 쓴다(다른 앱에서도 보이게).
// 안드로이드에 기대지 않아 단위 테스트로 잰다(NotesTest). 파일 읽고 쓰기는 device/NoteStore.kt.

/** 기획안의 그룹 칩. 사람이 더한 그룹은 NoteBook.groups 에 쌓인다 */
val DefaultGroups = listOf("가족", "친구", "회사", "거래처", "학교", "모임", "동네", "가게·병원")

/** 한꺼번에 이보다 많이 생기면 계정 동기화·폰 옮기기로 보고 알리지 않는다(저장한 날도 비운다) */
const val BulkNew = 5

/** 폰 연락처 한 사람을 가리키는 것. lookupKey 는 동기화로 바뀔 수 있어 id 와 함께 본다 */
@Serializable
data class ContactRef(val id: Long, val key: String = "", val name: String? = null)

@Serializable
data class Note(
    val contactId: Long,
    val lookupKey: String = "",
    /** 앱이 처음 본 날 'yyyy-MM-dd'. 앱을 깔기 전부터 있던 사람은 null */
    val savedOn: String? = null,
    /** 처음 볼 때의 이름(알림 글에 쓴다) */
    val name: String? = null,
    val group: String? = null,
    /** 만난 곳·계기 */
    val place: String? = null,
    val memo: String? = null,
    /** 새 사람 목록에서 '나중에'를 눌렀다 */
    val later: Boolean = false,
) {
    /** 사람이 남긴 것이 하나라도 있나 */
    val filled: Boolean get() = !group.isNullOrBlank() || !place.isNullOrBlank() || !memo.isNullOrBlank()

    /** 새로 저장했는데 아직 아무것도 남기지 않았다(목록 맨 위 '새로 저장한 사람'에 보인다) */
    val waiting: Boolean get() = savedOn != null && !filled && !later
}

@Serializable
data class NoteBook(
    val version: Int = 1,
    /** 처음 연락처를 훑은 날. 이날 있던 사람은 모두 '전부터 있던 사람'이다 */
    val baselineOn: String? = null,
    /** 지난번에 본 연락처들. 여기 없는 사람이 생기면 새로 저장한 사람이다 */
    val known: List<ContactRef> = emptyList(),
    val notes: List<Note> = emptyList(),
    /** 사람이 직접 더한 그룹(기본 그룹 뒤에 붙는다) */
    val groups: List<String> = emptyList(),
    /** 알림 권한을 한 번 물었다(다시 조르지 않는다) */
    val askedNotify: Boolean = false,
) {
    val allGroups: List<String> get() = (DefaultGroups + groups).distinct()

    /** 그 사람의 기록. lookupKey 가 먼저, 없으면 id 로 찾는다 */
    fun noteFor(id: Long, key: String): Note? =
        (if (key.isNotEmpty()) notes.firstOrNull { it.lookupKey == key } else null) ?: notes.firstOrNull { it.contactId == id }

    /** 그 사람의 기록을 고친다. 없으면 새로 만든다 */
    fun withNote(id: Long, key: String, change: (Note) -> Note): NoteBook {
        val old = noteFor(id, key)
        val new = change(old ?: Note(contactId = id, lookupKey = key)).copy(contactId = id, lookupKey = key)
        return copy(notes = if (old == null) notes + new else notes.map { if (it === old) new else it })
    }

    /** 그룹을 더한다(이미 있으면 그대로) */
    fun withGroup(name: String): NoteBook {
        val g = name.trim()
        return if (g.isEmpty() || g in allGroups) this else copy(groups = groups + g)
    }

    /** 최근에 쓴 만난 곳(칩으로 보인다). 새로 쓴 것이 앞 */
    fun recentPlaces(limit: Int = 6): List<String> =
        notes.asReversed().mapNotNull { it.place?.trim()?.ifEmpty { null } }.distinct().take(limit)
}

/** 연락처를 다시 훑은 결과: 고친 기록장과 새로 저장한 사람들(알릴 사람) */
data class Scan(val book: NoteBook, val fresh: List<Note>)

/**
 * 폰 연락처를 지난번과 견줘 새로 저장한 사람을 찾는다.
 *  - 처음 훑을 때는 있는 사람을 모두 '전부터 있던 사람'으로 적고 아무도 알리지 않는다.
 *  - id 나 lookupKey 둘 중 하나라도 지난번에 있었으면 같은 사람이다(동기화로 하나가 바뀌어도 새 사람으로 보지 않는다).
 *  - 새 사람이 BulkNew 보다 많으면 계정 동기화·폰 옮기기로 보고 알리지 않는다.
 *  - 기록의 id·lookupKey 가 바뀌었으면 따라 고친다. 지워진 사람의 기록은 남겨 둔다(다시 생길 수 있다).
 *  - 연락처가 하나도 안 읽히면(권한이 꺼짐 등) 아무것도 바꾸지 않는다.
 */
fun scanContacts(book: NoteBook, now: List<ContactRef>, today: String): Scan {
    if (now.isEmpty()) return Scan(book, emptyList())
    val current = now.map { it.copy(name = null) }
    if (book.baselineOn == null) return Scan(book.copy(baselineOn = today, known = current), emptyList())

    val knownIds = book.known.mapTo(HashSet()) { it.id }
    val knownKeys = book.known.mapNotNullTo(HashSet()) { it.key.ifEmpty { null } }
    val fresh = now.filter { it.id !in knownIds && (it.key.isEmpty() || it.key !in knownKeys) }

    // 기록이 가리키는 연락처를 지금 것으로 맞춘다
    val byKey = now.filter { it.key.isNotEmpty() }.associateBy { it.key }
    val byId = now.associateBy { it.id }
    var notes = book.notes.map { n ->
        val ref = (if (n.lookupKey.isNotEmpty()) byKey[n.lookupKey] else null) ?: byId[n.contactId]
        if (ref == null || (ref.id == n.contactId && ref.key == n.lookupKey)) n else n.copy(contactId = ref.id, lookupKey = ref.key)
    }

    val added = if (fresh.size > BulkNew) emptyList() else fresh
        .filter { f -> notes.none { it.contactId == f.id || (f.key.isNotEmpty() && it.lookupKey == f.key) } }
        .map { Note(contactId = it.id, lookupKey = it.key, savedOn = today, name = it.name?.trim()?.ifEmpty { null }) }
    notes = notes + added
    return Scan(book.copy(known = current, notes = notes), added)
}

/** 목록에서 이름 아래 한 줄: 소속 · 직함 → 없으면 그룹 · 만난 곳 → 없으면 첫 번호 */
fun subLineOf(person: Person, note: Note?): String? {
    val org = listOfNotNull(person.org?.trim()?.ifEmpty { null }, person.title?.trim()?.ifEmpty { null })
    if (org.isNotEmpty()) return org.joinToString(" · ")
    val ctx = listOfNotNull(note?.group?.trim()?.ifEmpty { null }, note?.place?.trim()?.ifEmpty { null })
    if (ctx.isNotEmpty()) return ctx.joinToString(" · ")
    return person.phones.firstOrNull()?.shown
}

/** '2026-12-18' → '2026년 12월 18일'. 형식이 다르면 그대로 */
fun longDate(day: String): String {
    val m = Regex("""(\d{4})-(\d{2})-(\d{2})""").matchEntire(day) ?: return day
    val (y, mo, d) = m.destructured
    return "${y}년 ${mo.toInt()}월 ${d.toInt()}일"
}

/** 폰 연락처의 소속들을 많이 쓴 순서로(소속 칸 칩). typed 가 있으면 그 글자가 든 것만, 똑같은 것은 뺀다 */
fun orgSuggestions(people: List<Person>, typed: String, limit: Int = 6): List<String> {
    val q = typed.filterNot { it.isWhitespace() }.lowercase()
    return people.mapNotNull { it.org?.trim()?.ifEmpty { null } }
        .groupingBy { it }.eachCount().entries
        .sortedWith(compareByDescending<Map.Entry<String, Int>> { it.value }.thenBy { it.key })
        .map { it.key }
        .filter { val k = it.filterNot(Char::isWhitespace).lowercase(); k.contains(q) && k != q }
        .take(limit)
}

val NoteJson = Json { ignoreUnknownKeys = true; encodeDefaults = false }

fun encodeBook(book: NoteBook): String = NoteJson.encodeToString(NoteBook.serializer(), book)

/** 읽을 수 없으면 null(파일이 깨졌을 때 덮어쓰지 않으려고 부르는 쪽이 가린다) */
fun decodeBook(text: String): NoteBook? = try { NoteJson.decodeFromString(NoteBook.serializer(), text) } catch (e: Exception) { null }
