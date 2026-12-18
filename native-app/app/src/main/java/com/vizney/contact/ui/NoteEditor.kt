package com.vizney.contact.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.vizney.contact.data.DefaultGroups
import com.vizney.contact.data.Note
import com.vizney.contact.data.Person
import com.vizney.contact.data.longDate
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 만남 기록 화면 (연락처 앱 작업 2): 새로 저장한 사람 알림을 누르면 열린다. 한 사람 화면의 '만남 기록'에서도 연다.
 *
 *  - 할 일은 그룹 칩 하나 누르기. 누르는 순간 남는다(다 했어요를 누르지 않고 나가도 된다). 다시 누르면 뺀다.
 *  - 소속·직함·만난 곳·메모는 원할 때만. 뒤로 나가도 적은 것은 남는다.
 *  - 소속·직함은 폰 연락처의 회사 칸에 쓴다(전화가 올 때, 카카오톡에서도 보이게). 그룹·만난 곳·메모는 폰 안 기록장에만.
 *  - 저장한 날은 이름 아래. 앱을 깔기 전부터 있던 사람은 모르므로 적지 않는다.
 */

/** 화면에서 적은 것 */
data class NoteDraft(val org: String, val title: String, val place: String, val memo: String)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NoteEditor(
    person: Person,
    note: Note?,
    groups: List<String>,
    recentPlaces: List<String>,
    orgHints: (String) -> List<String>,
    onGroup: (String?) -> Unit,
    onAddGroup: (String) -> Unit,
    onDone: (NoteDraft) -> Unit,
    onLater: (() -> Unit)? = null,
    scroll: Boolean = true,
) {
    val p = LocalPalette.current
    val group = note?.group
    var org by rememberSaveable(person.id) { mutableStateOf(person.org.orEmpty()) }
    var title by rememberSaveable(person.id) { mutableStateOf(person.title.orEmpty()) }
    var place by rememberSaveable(person.id) { mutableStateOf(note?.place.orEmpty()) }
    var memo by rememberSaveable(person.id) { mutableStateOf(note?.memo.orEmpty()) }
    var adding by rememberSaveable(person.id) { mutableStateOf(false) }
    var newGroup by rememberSaveable(person.id) { mutableStateOf("") }
    val draft = { NoteDraft(org, title, place, memo) }

    fun addGroup() {
        val g = newGroup.trim()
        if (g.isEmpty()) return
        onAddGroup(g)
        newGroup = ""
        adding = false
    }

    // 폰의 뒤로도 '다 했어요'와 같다: 적은 것을 남기고 나간다
    if (scroll) BackHandler { onDone(draft()) }
    Column(
        Modifier.fillMaxWidth().background(p.bg)
            .then(if (scroll) Modifier.fillMaxSize().imePadding() else Modifier),
    ) {
        TopBar(onBack = { onDone(draft()) })
        Column(if (scroll) Modifier.weight(1f).verticalScroll(rememberScrollState()) else Modifier) {
            Column(Modifier.padding(horizontal = Space.screen)) {
                Text(person.name, style = T.display, modifier = Modifier.semantics { heading() })
                if (note?.savedOn != null) {
                    Text("${longDate(note.savedOn)} 저장", style = T.sub, color = p.muted, modifier = Modifier.padding(top = 4.dp))
                }
                Spacer(Modifier.height(28.dp))
                Text("어디서 만난 분인가요?", style = T.header, modifier = Modifier.semantics { heading() })
                Spacer(Modifier.height(12.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    groups.forEach { g -> Chip(g, selected = g == group) { onGroup(if (g == group) null else g) } }
                    // 기록에 남은 그룹이 목록에 없을 때(다른 폰에서 옮겨 온 기록 등)도 보이게
                    if (group != null && group !in groups) Chip(group, selected = true) { onGroup(null) }
                    if (!adding) Chip("+ 직접 적기", selected = false) { adding = true }
                }
                if (adding) {
                    Spacer(Modifier.height(12.dp))
                    TextInput(
                        label = "새 그룹", value = newGroup, onValueChange = { newGroup = it.take(12) },
                        placeholder = "예: 성당, 등산 모임", onIme = ::addGroup,
                    )
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Pill("더하기", filled = true, enabled = newGroup.isNotBlank()) { addGroup() }
                        Pill("그만두기") { adding = false; newGroup = "" }
                    }
                }
                if (group != null) {
                    Spacer(Modifier.height(12.dp))
                    Row(
                        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Ic.check, contentDescription = null, tint = p.ink, modifier = Modifier.size(20.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("‘$group’ 그룹으로 남겼어요. 더 적을 것이 없으면 그대로 나가도 돼요.", style = T.sub, color = p.ink)
                    }
                }
            }

            SectionLabel("원할 때만 적기")
            Column(Modifier.padding(horizontal = Space.screen), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                Column {
                    TextInput(
                        label = "소속", value = org, onValueChange = { org = it }, placeholder = "회사, 학교, 동호회",
                        help = "소속과 직함은 폰 연락처의 회사 칸에 저장돼요.", imeAction = ImeAction.Next,
                    )
                    HintChips(orgHints(org)) { org = it }
                }
                TextInput(label = "직함", value = title, onValueChange = { title = it }, placeholder = "과장, 원장님", imeAction = ImeAction.Next)
                Column {
                    TextInput(label = "만난 곳·계기", value = place, onValueChange = { place = it }, placeholder = "지수 결혼식, 12월 세미나", imeAction = ImeAction.Next)
                    HintChips(recentPlaces.filter { it != place.trim() }) { place = it }
                }
                TextInput(label = "메모", value = memo, onValueChange = { memo = it }, placeholder = "딸 둘, 골프 좋아함")
            }
            Spacer(Modifier.height(12.dp))
        }
        BottomActions {
            BigButton("다 했어요", Modifier.fillMaxWidth()) { onDone(draft()) }
            if (onLater != null) BigButton("나중에", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary, onClick = onLater)
        }
    }
}

/** 칸 아래 고르기 칩(전에 쓴 소속, 최근 만난 곳). 누르면 칸에 들어간다 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HintChips(hints: List<String>, onPick: (String) -> Unit) {
    if (hints.isEmpty()) return
    FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        hints.forEach { h -> Pill(h) { onPick(h) } }
    }
}

// ── 디자인 보기와 화면 캡처에 쓰는 예시(이름은 모두 지어낸 것) ─────────────────────

@Composable
fun ExampleNoteNew() {
    val person = Person(10, "", "윤서진", org = null)
    NoteEditor(
        person, Note(10, savedOn = "2026-12-18", name = "윤서진"), DefaultGroups,
        recentPlaces = listOf("지수 결혼식", "12월 세미나"), orgHints = { listOf("ABC전자", "테니스 동호회") },
        onGroup = {}, onAddGroup = {}, onDone = {}, onLater = {}, scroll = false,
    )
}

@Composable
fun ExampleNotePicked() {
    val person = Person(11, "", "김철수", org = "ABC전자", title = "과장")
    NoteEditor(
        person, Note(11, savedOn = "2026-12-18", group = "거래처", place = "12월 세미나"), DefaultGroups + "성당",
        recentPlaces = listOf("12월 세미나", "지수 결혼식"), orgHints = { emptyList() },
        onGroup = {}, onAddGroup = {}, onDone = {}, scroll = false,
    )
}
