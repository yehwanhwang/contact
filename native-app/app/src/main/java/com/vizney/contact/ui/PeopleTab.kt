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
import androidx.compose.runtime.Composable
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
import com.vizney.contact.data.Person
import com.vizney.contact.data.PhoneLine
import com.vizney.contact.data.searchPeople
import com.vizney.contact.data.sectionsOf
import com.vizney.contact.data.sortPeople
import com.vizney.contact.device.PhoneBook
import com.vizney.contact.device.findActivity
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Size
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.withContext

/*
 * 사람 탭: 폰 연락처 목록과 찾기, 한 사람 화면.
 *
 *  - 로그인 없이 쓴다. 처음에 연락처 권한(읽기·고치기)을 한 번 묻는다. 연락처는 폰 밖으로 나가지 않는다.
 *  - 목록은 가나다순, 머리는 ㄱ~ㅎ·A~Z·#. 즐겨찾기(폰 연락처의 별표)는 맨 위에 한 번 더.
 *  - 이름 아래 한 줄은 소속 · 직함(폰 연락처의 회사 칸). 없으면 번호.
 *  - 다른 앱에서 연락처를 저장하거나 고치면 목록이 저절로 바뀐다.
 *  - 그룹·만난 곳은 작업 2, 이름 정돈은 작업 3 에서 얹는다.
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

/** 권한을 받은 뒤: 목록 ↔ 한 사람 화면 */
@Composable
private fun PeopleBrowser(say: (String) -> Unit) {
    val context = LocalContext.current
    var people by remember { mutableStateOf<List<Person>?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var openId by rememberSaveable { mutableStateOf<Long?>(null) }

    LaunchedEffect(Unit) {
        people = withContext(Dispatchers.IO) { PhoneBook.read(context.applicationContext) }
        PhoneBook.changes(context.applicationContext).collectLatest {
            delay(400) // 동기화처럼 잇달아 바뀔 때 한 번만 읽는다
            people = withContext(Dispatchers.IO) { PhoneBook.read(context.applicationContext) }
        }
    }

    val list = people
    val open = list?.firstOrNull { it.id == openId }
    if (open != null) {
        BackHandler { openId = null }
        PersonDetail(
            open,
            onBack = { openId = null },
            onCall = { phone -> context.dial(phone) },
            onOpenInContacts = {
                try { context.startActivity(PhoneBook.viewIntent(open)) } catch (e: ActivityNotFoundException) { say("연락처 앱을 열지 못했어요.") }
            },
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
    PeopleList(list, query, onQuery = { query = it }, onOpen = { openId = it.id })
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

/** 사람 목록과 찾기 칸. people 은 가나다순(sortPeople) */
@Composable
fun PeopleList(people: List<Person>, query: String, onQuery: (String) -> Unit, onOpen: (Person) -> Unit, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    val found = remember(people, query) { searchPeople(people, query) }
    val searching = query.isNotBlank()
    val sections = remember(found, searching) { if (searching) emptyList() else sectionsOf(found) }
    val starred = remember(people, searching) { if (searching) emptyList() else people.filter { it.starred } }

    LazyColumn(modifier.fillMaxSize().background(p.bg)) {
        item(key = "title") { ScreenTitle("사람", sub = if (people.isEmpty()) null else "${people.size}명") }
        if (people.isEmpty()) {
            item(key = "empty") { Empty("폰 연락처가 비어 있어요. 전화 앱이나 연락처 앱에서 저장하면 여기에 보여요.") }
            return@LazyColumn
        }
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
                items(found, key = { "f${it.id}" }) { PersonLine(it, onOpen) }
            }
            return@LazyColumn
        }
        if (starred.isNotEmpty()) {
            item(key = "starred") { SectionLabel("즐겨찾기") }
            items(starred, key = { "s${it.id}" }) { PersonLine(it, onOpen) }
        }
        for ((head, group) in sections) {
            item(key = "h$head") { SectionLabel(head) }
            items(group, key = { "a${it.id}" }) { PersonLine(it, onOpen) }
        }
        item(key = "end") { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun PersonLine(person: Person, onOpen: (Person) -> Unit) {
    Column {
        PersonRow(person.name, sub = person.subLine, onClick = { onOpen(person) })
        Divider(inset = true)
    }
}

/** 한 사람 화면: 이름 아래 소속 · 직함, 번호마다 전화 줄, 폰 연락처 앱에서 열기 */
@Composable
fun PersonDetail(person: Person, onBack: () -> Unit, onCall: (String) -> Unit, onOpenInContacts: () -> Unit, scroll: Boolean = true) {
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
        Spacer(Modifier.height(28.dp))
        Column(Modifier.padding(horizontal = Space.screen)) {
            BigButton("연락처 앱에서 열기", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary, onClick = onOpenInContacts)
            Spacer(Modifier.height(8.dp))
            Text("번호를 고치거나 지우는 일은 연락처 앱에서 해요.", style = T.small, color = p.muted)
        }
        Spacer(Modifier.height(24.dp))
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

@Composable
fun ExamplePeopleList() {
    Box(Modifier.fillMaxWidth().height(980.dp)) { PeopleList(ExamplePeople, "", {}, {}) }
}

@Composable
fun ExamplePeopleSearch() {
    Box(Modifier.fillMaxWidth().height(520.dp)) { PeopleList(ExamplePeople, "ㄱㅊ", {}, {}) }
}

@Composable
fun ExamplePersonDetail() {
    PersonDetail(ExamplePeople.first { it.name == "박영희" }, {}, {}, {}, scroll = false)
}

@Composable
fun ExampleContactsAsk() {
    Column {
        ContactsAsk(blocked = false, onAsk = {}, onSettings = {}, scroll = false)
        Divider(thick = true)
        ContactsAsk(blocked = true, onAsk = {}, onSettings = {}, scroll = false)
    }
}
