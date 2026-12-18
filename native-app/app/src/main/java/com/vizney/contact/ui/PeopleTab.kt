package com.vizney.contact.ui

import android.content.ActivityNotFoundException
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import android.Manifest
import android.os.Build
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.core.app.ActivityCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.vizney.contact.data.Note
import com.vizney.contact.data.NoteBook
import com.vizney.contact.data.Person
import com.vizney.contact.data.longDate
import com.vizney.contact.data.orgSuggestions
import com.vizney.contact.data.subLineOf
import com.vizney.contact.data.PhoneLine
import com.vizney.contact.data.searchPeople
import com.vizney.contact.data.sectionsOf
import com.vizney.contact.data.sortPeople
import com.vizney.contact.device.ContactsJob
import com.vizney.contact.device.NewContacts
import com.vizney.contact.device.NoteStore
import com.vizney.contact.device.PhoneBook
import com.vizney.contact.device.findActivity
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Size
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/*
 * 사람 탭: 폰 연락처 목록과 찾기, 한 사람 화면.
 *
 *  - 로그인 없이 쓴다. 처음에 연락처 권한(읽기·고치기)을 한 번 묻는다. 연락처는 폰 밖으로 나가지 않는다.
 *  - 목록은 가나다순, 머리는 ㄱ~ㅎ·A~Z·#. 즐겨찾기(폰 연락처의 별표)는 맨 위에 한 번 더.
 *  - 이름 아래 한 줄은 소속 · 직함(폰 연락처의 회사 칸). 없으면 번호.
 *  - 다른 앱에서 연락처를 저장하거나 고치면 목록이 저절로 바뀐다.
 *  - 만남 기록(작업 2): 새로 저장한 사람은 맨 위 '새로 저장한 사람'에 모이고, 누르면 그룹 칩 화면(NoteEditor).
 *    이름 아래 한 줄은 소속이 없으면 그룹 · 만난 곳. 찾기도 그룹·만난 곳·메모를 본다.
 *  - 이름 정돈은 작업 3 에서 얹는다.
 */

private sealed interface Access {
    data object Checking : Access
    /** 아직 묻지 않았거나, 한 번 거절해 다시 물을 수 있다 */
    data object Ask : Access
    /** '다시 묻지 않음'으로 막혔다: 설정에서 켜야 한다 */
    data object Blocked : Access
    data object Granted : Access
}

@Composable
fun PeopleTab(say: (String) -> Unit) {
    val context = LocalContext.current
    val activity = remember(context) { context.findActivity() }
    var access by remember { mutableStateOf<Access>(Access.Checking) }
    var asked by rememberSaveable { mutableStateOf(false) }

    fun refresh() {
        access = when {
            PhoneBook.granted(context) -> Access.Granted
            // 물어본 뒤인데 안드로이드가 다시 물을 수 없다고 하면 '다시 묻지 않음'이 눌린 것
            asked && activity != null && !ActivityCompat.shouldShowRequestPermissionRationale(activity, PhoneBook.permissions[0]) -> Access.Blocked
            else -> Access.Ask
        }
    }

    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        asked = true
        refresh()
    }

    // 설정에서 권한을 켜고(끄고) 돌아왔을 때 다시 본다
    DisposableEffect(activity) {
        val owner = activity as? ComponentActivity
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) refresh() }
        owner?.lifecycle?.addObserver(observer)
        refresh()
        onDispose { owner?.lifecycle?.removeObserver(observer) }
    }

    when (access) {
        Access.Checking -> Unit
        Access.Ask, Access.Blocked -> ContactsAsk(
            blocked = access == Access.Blocked,
            onAsk = { ask.launch(PhoneBook.permissions) },
            onSettings = {
                try { context.startActivity(PhoneBook.settingsIntent(context)) } catch (e: ActivityNotFoundException) { say("설정을 열지 못했어요.") }
            },
        )
        Access.Granted -> PeopleBrowser(say)
    }
}

/** 권한을 받은 뒤: 목록 ↔ 한 사람 화면 ↔ 만남 기록 화면 */
@Composable
private fun PeopleBrowser(say: (String) -> Unit) {
    val context = LocalContext.current
    val app = context.applicationContext
    val scope = rememberCoroutineScope()
    var people by remember { mutableStateOf<List<Person>?>(null) }
    val book by NoteStore.book.collectAsState()
    var query by rememberSaveable { mutableStateOf("") }
    var openId by rememberSaveable { mutableStateOf<Long?>(null) }
    var editId by rememberSaveable { mutableStateOf<Long?>(null) }

    LaunchedEffect(Unit) {
        NoteStore.ready()
        ContactsJob.schedule(app)
        people = withContext(Dispatchers.IO) { PhoneBook.read(app) }
        NewContacts.check(app)
        PhoneBook.changes(app).collectLatest {
            delay(400) // 동기화처럼 잇달아 바뀔 때 한 번만 읽는다
            people = withContext(Dispatchers.IO) { PhoneBook.read(app) }
            NewContacts.check(app)
        }
    }

    val list = people
    // 알림을 눌러 열렸으면 그 사람의 만남 기록 화면으로
    val request by NewContacts.openRequest.collectAsState()
    LaunchedEffect(request, list) {
        val (id, key) = request ?: return@LaunchedEffect
        if (list == null) return@LaunchedEffect
        NewContacts.openRequest.value = null
        val who = list.firstOrNull { key.isNotEmpty() && it.lookupKey == key } ?: list.firstOrNull { it.id == id }
        if (who == null) say("그 사람을 연락처에서 찾지 못했어요.") else { query = ""; openId = null; editId = who.id }
    }

    val noteOf: (Person) -> Note? = { book.noteFor(it.id, it.lookupKey) }
    fun save(person: Person, change: (Note) -> Note) {
        scope.launch {
            NoteStore.update { it.withNote(person.id, person.lookupKey, change) }
            NewContacts.dismiss(app, person.id)
        }
    }

    val editing = list?.firstOrNull { it.id == editId }
    if (editing != null) {
        val note = noteOf(editing)
        val close = { editId = null }
        val done: (NoteDraft) -> Unit = { d ->
            close()
            save(editing) { it.copy(place = d.place.trim().ifEmpty { null }, memo = d.memo.trim().ifEmpty { null }, later = false) }
            val org = d.org.trim()
            val title = d.title.trim()
            if (org != editing.org.orEmpty() || title != editing.title.orEmpty()) {
                scope.launch {
                    val ok = withContext(Dispatchers.IO) { PhoneBook.writeOrg(app, editing.id, org, title) }
                    if (!ok) say("소속·직함을 폰 연락처에 쓰지 못했어요.")
                }
            }
        }
        NoteEditorRoute(
            editing, note, book, list, done,
            onGroup = { g -> save(editing) { it.copy(group = g, later = false) } },
            onAddGroup = { g ->
                scope.launch {
                    NoteStore.update { it.withGroup(g).withNote(editing.id, editing.lookupKey) { n -> n.copy(group = g, later = false) } }
                    NewContacts.dismiss(app, editing.id)
                }
            },
            onLater = if (note?.waiting == true) ({ close(); save(editing) { it.copy(later = true) } }) else null,
        )
        return
    }

    val open = list?.firstOrNull { it.id == openId }
    if (open != null) {
        BackHandler { openId = null }
        PersonDetail(
            open,
            note = noteOf(open),
            onBack = { openId = null },
            onCall = { phone -> context.dial(phone) },
            onOpenInContacts = {
                try { context.startActivity(PhoneBook.viewIntent(open)) } catch (e: ActivityNotFoundException) { say("연락처 앱을 열지 못했어요.") }
            },
            onEditNote = { editId = open.id },
        )
        return
    }
    if (list == null) {
        // 폰 안에서 읽어 보통 금방 끝난다. 0.6초가 넘을 때만 보인다(웹과 같다)
        var slow by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) { delay(600); slow = true }
        Column(Modifier.fillMaxSize()) {
            ScreenTitle("사람")
            if (slow) Loading()
        }
        return
    }
    val waiting = remember(list, book) { waitingPeople(list, book) }
    PeopleList(
        list, query, onQuery = { query = it }, onOpen = { openId = it.id },
        noteOf = noteOf, waiting = waiting, onOpenNote = { editId = it.id },
        top = { NotifyAsk(book) },
    )
}

/** 만남 기록 화면. 뒤로(폰의 뒤로 포함)는 '다 했어요'와 같다 */
@Composable
private fun NoteEditorRoute(
    person: Person, note: Note?, book: NoteBook, people: List<Person>, onDone: (NoteDraft) -> Unit,
    onGroup: (String?) -> Unit, onAddGroup: (String) -> Unit, onLater: (() -> Unit)?,
) {
    NoteEditor(
        person, note, book.allGroups, book.recentPlaces(),
        orgHints = { typed -> orgSuggestions(people, typed) },
        onGroup = onGroup, onAddGroup = onAddGroup, onDone = onDone, onLater = onLater,
    )
}

/** 새로 저장했는데 아직 아무것도 남기지 않은 사람들. 최근에 저장한 사람이 위 */
fun waitingPeople(people: List<Person>, book: NoteBook): List<Person> =
    people.mapNotNull { p -> book.noteFor(p.id, p.lookupKey)?.takeIf { it.waiting }?.let { p to it.savedOn.orEmpty() } }
        .sortedByDescending { it.second }
        .map { it.first }

/** 안드로이드 13+ 에서 알림 권한을 한 번 묻는다. 거절하거나 '괜찮아요'면 다시 묻지 않는다 */
@Composable
private fun NotifyAsk(book: NoteBook) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var allowed by remember { mutableStateOf(NewContacts.canNotify(context)) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {
        allowed = NewContacts.canNotify(context)
        scope.launch { NoteStore.update { b -> b.copy(askedNotify = true) } }
    }
    if (Build.VERSION.SDK_INT < 33 || allowed || book.askedNotify) return
    NotifyNotice(
        onAllow = { ask.launch(Manifest.permission.POST_NOTIFICATIONS) },
        onSkip = { scope.launch { NoteStore.update { b -> b.copy(askedNotify = true) } } },
    )
}

@Composable
fun NotifyNotice(onAllow: () -> Unit, onSkip: () -> Unit) {
    Notice(
        "새로 저장한 사람을 알려 드릴까요?",
        modifier = Modifier.padding(top = 8.dp, bottom = 4.dp),
        body = "연락처를 저장하면 바로 알려 드려요. 알림을 눌러 어디서 만났는지 하나만 고르면 돼요.",
    ) {
        BigButton("알림 켜기", Modifier.fillMaxWidth(), onClick = onAllow)
        Pill("괜찮아요", modifier = Modifier.align(Alignment.CenterHorizontally), onClick = onSkip)
    }
}

/** 연락처 권한을 묻는 화면 */
@Composable
fun ContactsAsk(blocked: Boolean, onAsk: () -> Unit, onSettings: () -> Unit, scroll: Boolean = true) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).then(if (scroll) Modifier.fillMaxSize().verticalScroll(rememberScrollState()) else Modifier)) {
        ScreenTitle("사람")
        Column(Modifier.padding(horizontal = Space.screen)) {
            Spacer(Modifier.height(12.dp))
            Text("폰 연락처를 여기서 보고 정돈하려면, 연락처를 읽고 고칠 수 있게 허락해 주세요.", style = T.body)
            Spacer(Modifier.height(12.dp))
            Text("연락처는 폰 밖으로 나가지 않아요.", style = T.bodyBold)
            Spacer(Modifier.height(6.dp))
            Text("이름을 고칠 때는 늘 먼저 보여 드려요.", style = T.sub, color = p.muted)
            Spacer(Modifier.height(28.dp))
            if (blocked) {
                BigButton("설정에서 허락하기", Modifier.fillMaxWidth(), onClick = onSettings)
                Spacer(Modifier.height(10.dp))
                Text("권한 → 연락처 → 허용을 눌러 주세요.", style = T.sub, color = p.muted)
            } else {
                BigButton("연락처 허락하기", Modifier.fillMaxWidth(), onClick = onAsk)
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

/**
 * 사람 목록과 찾기 칸. people 은 가나다순(sortPeople).
 * @param waiting 새로 저장했는데 아직 아무것도 남기지 않은 사람(맨 위, 누르면 만남 기록 화면)
 * @param top 찾기 칸 위에 놓을 것(알림 켜기 안내)
 */
@Composable
fun PeopleList(
    people: List<Person>,
    query: String,
    onQuery: (String) -> Unit,
    onOpen: (Person) -> Unit,
    modifier: Modifier = Modifier,
    noteOf: (Person) -> Note? = { null },
    waiting: List<Person> = emptyList(),
    onOpenNote: (Person) -> Unit = onOpen,
    top: @Composable () -> Unit = {},
) {
    val p = LocalPalette.current
    val found = remember(people, query, noteOf) { searchPeople(people, query, noteOf) }
    val searching = query.isNotBlank()
    val sections = remember(found, searching) { if (searching) emptyList() else sectionsOf(found) }
    val starred = remember(people, searching) { if (searching) emptyList() else people.filter { it.starred } }

    LazyColumn(modifier.fillMaxSize().background(p.bg)) {
        item(key = "title") { ScreenTitle("사람", sub = if (people.isEmpty()) null else "${people.size}명") }
        if (people.isEmpty()) {
            item(key = "empty") { Empty("폰 연락처가 비어 있어요. 전화 앱이나 연락처 앱에서 저장하면 여기에 보여요.") }
            return@LazyColumn
        }
        item(key = "top") { top() }
        item(key = "search") {
            TextInput(
                label = "찾기", value = query, onValueChange = onQuery,
                placeholder = "이름, 소속, 번호", imeAction = ImeAction.Search,
                modifier = Modifier.padding(horizontal = Space.screen).padding(top = 8.dp, bottom = 4.dp),
            )
        }
        if (searching) {
            if (found.isEmpty()) {
                item(key = "none") { Empty("‘${query.trim()}’에 맞는 사람이 없어요.") }
            } else {
                item(key = "found") { SectionLabel("찾은 사람 ${found.size}명") }
                items(found, key = { "f${it.id}" }) { PersonLine(it, noteOf(it), onOpen) }
            }
            return@LazyColumn
        }
        if (waiting.isNotEmpty()) {
            item(key = "waiting") { SectionLabel("새로 저장한 사람") }
            items(waiting, key = { "w${it.id}" }) { person ->
                val saved = noteOf(person)?.savedOn
                Column {
                    PersonRow(
                        person.name,
                        flag = if (saved != null) "${longDate(saved).substringAfter("년 ")} 저장 · 어디서 만났나요?" else "어디서 만났나요?",
                        onClick = { onOpenNote(person) },
                    )
                    Divider(inset = true)
                }
            }
        }
        if (starred.isNotEmpty()) {
            item(key = "starred") { SectionLabel("즐겨찾기") }
            items(starred, key = { "s${it.id}" }) { PersonLine(it, noteOf(it), onOpen) }
        }
        for ((head, group) in sections) {
            item(key = "h$head") { SectionLabel(head) }
            items(group, key = { "a${it.id}" }) { PersonLine(it, noteOf(it), onOpen) }
        }
        item(key = "end") { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun PersonLine(person: Person, note: Note?, onOpen: (Person) -> Unit) {
    Column {
        PersonRow(person.name, sub = subLineOf(person, note), onClick = { onOpen(person) })
        Divider(inset = true)
    }
}

/** 한 사람 화면: 이름 아래 소속 · 직함, 번호마다 전화 줄, 만남 기록, 폰 연락처 앱에서 열기 */
@Composable
fun PersonDetail(
    person: Person,
    onBack: () -> Unit,
    onCall: (String) -> Unit,
    onOpenInContacts: () -> Unit,
    scroll: Boolean = true,
    note: Note? = null,
    onEditNote: () -> Unit = {},
) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).then(if (scroll) Modifier.fillMaxSize().verticalScroll(rememberScrollState()) else Modifier)) {
        TopBar(onBack)
        Row(Modifier.padding(horizontal = Space.screen, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            NameMark(person.name, size = Size.nameMarkLarge)
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(person.name, style = T.display)
                val sub = listOfNotNull(person.org, person.title).joinToString(" · ")
                if (sub.isNotEmpty()) Text(sub, style = T.sub, color = p.muted, modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (person.phones.isNotEmpty()) {
            SectionLabel("전화번호")
            person.phones.forEach { line ->
                ContactRow(line.label, line.stored, onClick = { onCall(line.number) })
                Divider(inset = true)
            }
        } else {
            Spacer(Modifier.height(16.dp))
            Text("저장된 번호가 없어요.", style = T.body, color = p.muted, modifier = Modifier.padding(horizontal = Space.screen))
        }
        NoteFacts(note, onEditNote)
        Spacer(Modifier.height(28.dp))
        Column(Modifier.padding(horizontal = Space.screen)) {
            BigButton("연락처 앱에서 열기", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary, onClick = onOpenInContacts)
            Spacer(Modifier.height(8.dp))
            Text("번호를 고치거나 지우는 일은 연락처 앱에서 해요.", style = T.small, color = p.muted)
        }
        Spacer(Modifier.height(24.dp))
    }
}

/** 한 사람 화면의 만남 기록: 그룹, 만난 곳, 메모, 저장한 날. 항목 이름 아래에 값 */
@Composable
private fun NoteFacts(note: Note?, onEdit: () -> Unit) {
    val p = LocalPalette.current
    SectionLabel("만남 기록")
    val facts = listOfNotNull(
        note?.group?.let { "그룹" to it },
        note?.place?.let { "만난 곳·계기" to it },
        note?.memo?.let { "메모" to it },
        note?.savedOn?.let { "저장한 날" to longDate(it) },
    )
    Column(Modifier.padding(horizontal = Space.screen)) {
        if (facts.isEmpty()) {
            Text("어디서 만났는지 아직 남기지 않았어요.", style = T.body, color = p.muted)
        } else {
            facts.forEach { (label, value) ->
                Column(Modifier.padding(vertical = 6.dp)) {
                    Text(label, style = T.small, color = p.muted)
                    Text(value, style = T.body)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        val filled = note?.filled == true
        BigButton(
            if (filled) "만남 기록 고치기" else "어디서 만났는지 남기기", Modifier.fillMaxWidth(),
            kind = if (filled) ButtonKind.Secondary else ButtonKind.Primary, onClick = onEdit,
        )
    }
}

// ── 디자인 보기와 화면 캡처에 쓰는 예시(이름은 모두 지어낸 것) ─────────────────────

val ExamplePeople: List<Person> = sortPeople(
    listOf(
        Person(1, "", "김철수", listOf(PhoneLine("010-1234-5678", "휴대전화")), org = "ABC전자", title = "과장", starred = true),
        Person(2, "", "박영희", listOf(PhoneLine("01023456789", "휴대전화"), PhoneLine("02-555-1234", "회사")), org = "거래처", title = "대리"),
        Person(3, "", "김순덕", listOf(PhoneLine("010-5555-8888", "휴대전화")), starred = true),
        Person(4, "", "이민호", listOf(PhoneLine("010-7777-6666", "휴대전화")), org = "테니스 동호회"),
        Person(5, "", "정미경", listOf(PhoneLine("010-3333-2222", "휴대전화")), org = "이웃"),
        Person(6, "", "최명자", listOf(PhoneLine("010-1111-2222", "휴대전화")), org = "교회"),
        Person(7, "", "행복요양원", listOf(PhoneLine("031-456-7890", "대표 번호"))),
        Person(8, "", "Daniel Kim", listOf(PhoneLine("+1 415 555 0101", "휴대전화")), org = "Acme"),
        Person(9, "", "철수형 🍺", listOf(PhoneLine("010-9999-0000", "휴대전화"))),
    ),
)

/** 예시 기록: 박영희는 거래처·12월 세미나, 윤서진은 오늘 새로 저장 */
val ExampleBook: NoteBook = NoteBook(
    baselineOn = "2026-11-01",
    notes = listOf(
        Note(2, savedOn = "2026-12-02", group = "거래처", place = "12월 세미나", memo = "딸 둘, 골프 좋아함"),
        Note(5, group = "동네"),
        Note(10, savedOn = "2026-12-18", name = "윤서진"),
    ),
)

private val ExamplePeopleWithNew = sortPeople(ExamplePeople + Person(10, "", "윤서진", listOf(PhoneLine("010-4444-1212", "휴대전화"))))

@Composable
fun ExamplePeopleList() {
    Box(Modifier.fillMaxWidth().height(980.dp)) {
        PeopleList(
            ExamplePeopleWithNew, "", {}, {},
            noteOf = { ExampleBook.noteFor(it.id, it.lookupKey) },
            waiting = waitingPeople(ExamplePeopleWithNew, ExampleBook),
        )
    }
}

@Composable
fun ExampleNotifyNotice() {
    NotifyNotice({}, {})
}

@Composable
fun ExamplePeopleSearch() {
    Box(Modifier.fillMaxWidth().height(520.dp)) { PeopleList(ExamplePeople, "ㄱㅊ", {}, {}) }
}

@Composable
fun ExamplePersonDetail() {
    PersonDetail(ExamplePeople.first { it.name == "박영희" }, {}, {}, {}, scroll = false, note = ExampleBook.noteFor(2, ""))
}

@Composable
fun ExampleContactsAsk() {
    Column {
        ContactsAsk(blocked = false, onAsk = {}, onSettings = {}, scroll = false)
        Divider(thick = true)
        ContactsAsk(blocked = true, onAsk = {}, onSettings = {}, scroll = false)
    }
}
