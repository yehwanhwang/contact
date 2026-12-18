package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.vizney.contact.data.formatPhone
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 디자인 보기: 디자인 시스템의 값과 부품을 한곳에 모은 화면.
 * 화면 캡처 테스트(DesignShotsTest)가 부분마다 찍어 밝은·어두운 화면, 글자 150%·200% 에서 어떻게 보이는지 남긴다.
 * 이름은 모두 지어낸 예시다.
 */

/** 디자인 보기의 부분들. 캡처 테스트가 하나씩 찍는다 */
class GalleryPart(val name: String, val content: @Composable () -> Unit)

val GalleryParts: List<GalleryPart> = listOf(
    GalleryPart("tokens") { GalleryTokens() },
    GalleryPart("buttons") { GalleryButtons() },
    GalleryPart("rows") { GalleryRows() },
    GalleryPart("fields") { GalleryFields() },
    GalleryPart("overlays") { GalleryOverlays() },
    GalleryPart("example-home") { ExampleHome() },
    GalleryPart("example-person") { ExamplePerson() },
    // 연락처 앱 (작업 1): 아래 탭, 권한 묻기, 사람 목록·찾기, 한 사람
    GalleryPart("app-tabs") { ExampleTabBar() },
    GalleryPart("people-ask") { ExampleContactsAsk() },
    GalleryPart("people-list") { ExamplePeopleList() },
    GalleryPart("people-search") { ExamplePeopleSearch() },
    GalleryPart("people-detail") { ExamplePersonDetail() },
    // 만남 기록 (작업 2): 알림 켜기 안내, 새로 저장한 사람의 그룹 칩 화면, 고른 뒤
    GalleryPart("note-notify") { ExampleNotifyNotice() },
    GalleryPart("note-new") { ExampleNoteNew() },
    GalleryPart("note-picked") { ExampleNotePicked() },
)

@Composable
fun DesignGallery(onBack: () -> Unit) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).verticalScroll(rememberScrollState())) {
        TopBar(onBack, "디자인 보기")
        GalleryParts.forEach { part ->
            part.content()
            Spacer(Modifier.height(24.dp))
            Divider(thick = true)
        }
    }
}

@Composable
private fun GalleryHead(text: String) {
    ScreenTitle(text)
}

@Composable
fun GalleryTokens() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 16.dp)) {
        GalleryHead("색과 글자")
        SectionLabel("색")
        val swatches = listOf("bg" to p.bg, "ink" to p.ink, "muted" to p.muted, "line" to p.line, "soft" to p.soft, "red" to p.red)
        Swatches(swatches)
        SectionLabel("사람의 색 (줄 왼쪽 막대에만)")
        Row(Modifier.padding(horizontal = Space.screen), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            p.tones.forEach { Box(Modifier.size(36.dp, 8.dp).clip(Shapes.bar).background(it)) }
        }
        SectionLabel("글자 (폰 글자 크기를 따른다)")
        Column(Modifier.padding(horizontal = Space.screen), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            TypeSample("화면 제목 30", T.title)
            TypeSample("창 제목 19", T.header)
            TypeSample("본문 17 연락이 안 될 때 전화해 볼 사람", T.body)
            TypeSample("이름 17 김영숙", T.rowTitle)
            TypeSample("덧붙이는 글 15 11월 17일에 확인", T.sub, p.muted)
            TypeSample("010-1234-5678", T.phoneBig)
            TypeSample("010-1234-5678", T.phone, p.muted)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Swatches(items: List<Pair<String, Color>>) {
    val p = LocalPalette.current
    FlowRow(Modifier.padding(horizontal = Space.screen), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        items.forEach { (name, color) ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(44.dp).clip(Shapes.field).background(color).border(1.dp, p.line, Shapes.field))
                Text(name, style = T.small, color = p.muted)
            }
        }
    }
}

@Composable
private fun TypeSample(text: String, style: TextStyle, color: Color = LocalPalette.current.ink) {
    Text(text, style = style, color = color)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GalleryButtons() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 16.dp)) {
        GalleryHead("버튼")
        SectionLabel("큰 버튼 (할 일은 한 화면에 하나)")
        Column(Modifier.padding(horizontal = Space.screen), verticalArrangement = Arrangement.spacedBy(Space.buttonGap)) {
            BigButton("연락처 넣기", Modifier.fillMaxWidth()) {}
            BigButton("연결하기", Modifier.fillMaxWidth(), kind = ButtonKind.Secondary) {}
            BigButton("연결에서 나가기", Modifier.fillMaxWidth(), kind = ButtonKind.Danger) {}
            BigButton("넣는 중이에요", Modifier.fillMaxWidth(), enabled = false) {}
            KakaoButton("카카오로 시작하기", Modifier.fillMaxWidth()) {}
        }
        SectionLabel("알약·칩·아이콘")
        FlowRow(Modifier.padding(horizontal = Space.screen), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill("한 분 더 고르기", filled = true, icon = Ic.plus) {}
            Pill("링크 보내기", icon = Ic.share) {}
            CallMark()
            CallMark(iconOnly = true)
        }
        Spacer(Modifier.height(10.dp))
        var org by remember { mutableStateOf("가족") }
        FlowRow(Modifier.padding(horizontal = Space.screen), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("가족", "친구", "교회", "직장").forEach { Chip(it, selected = org == it) { org = it } }
        }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            IconBtn(Ic.back, "뒤로") {}
            IconBtn(Ic.settings, "설정") {}
            IconBtn(Ic.close, "닫기") {}
            Spacer(Modifier.width(8.dp))
            Badge(3)
            Spacer(Modifier.width(12.dp))
            Flag("확인한 지 오래됐어요")
        }
    }
}

@Composable
fun GalleryRows() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 16.dp)) {
        GalleryHead("줄")
        SectionLabel("연결된 사람")
        PersonRow("이순자", sub = "11월 17일에 확인", tone = 0) {}
        Divider(inset = true)
        PersonRow("최명자", flag = "확인한 지 오래됐어요", tone = 1) {}
        Divider(inset = true)
        PersonRow("김민준", sub = "비상연락처 3명", me = true) {}
        SectionLabel("비상연락처 (누르면 전화)")
        ContactRow("박정호", "01023456789", org = "교회") {}
        Divider(inset = true)
        ContactRow("서울아산병원 간호사실", "0230101234", org = "병원") {}
        SectionLabel("내 비상연락처 (누르면 고치기)")
        ContactRow("김순덕", "01012345678", org = "이웃", action = RowAction.Edit) {}
        Divider(inset = true)
        ContactRow("한지우", "01098765432", action = RowAction.Edit, enabled = false) {}
        SectionLabel("시작하기")
        StepRow(1, "내 비상연락처 넣기", state = StepState.Next, note = "연락이 안 될 때 가족이 전화해 볼 사람이에요") {}
        StepRow(2, "연결하기", state = StepState.Waiting, note = "링크를 보냈어요. 누르면 여기에 떠요")
    }
}

@Composable
fun GalleryFields() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 16.dp)) {
        GalleryHead("입력과 알림")
        Column(Modifier.padding(horizontal = Space.form), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            TextInput("이름", "김순덕", {}, kind = FieldKind.Name, imeAction = ImeAction.Next)
            TextInput("전화번호", "", {}, kind = FieldKind.Phone, placeholder = "010-1234-5678")
            TextInput("전화번호", "010-12", {}, kind = FieldKind.Phone, error = "전화번호를 확인해 주세요. 예: 010-1234-5678")
        }
        SectionLabel("지금 볼 것")
        Notice("박정호님이 들어오려고 해요", body = "받아 주면 서로의 비상연락처를 볼 수 있어요") {
            BigButton("받아 주기", Modifier.fillMaxWidth()) {}
        }
        SectionLabel("알림")
        ToastBox("김순덕님을 넣었어요")
        Loading()
        Empty("아직 넣은 비상연락처가 없어요")
    }
}

@Composable
fun GalleryOverlays() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.soft).padding(bottom = 16.dp)) {
        Box(Modifier.background(p.bg)) { GalleryHead("창") }
        Spacer(Modifier.height(16.dp))
        Box(Modifier.padding(horizontal = 24.dp)) {
            ConfirmBody("연결에서 나갈까요?", "나가면 서로의 비상연락처를 더 볼 수 없어요", "나가기", {}, {}, danger = true)
        }
        Spacer(Modifier.height(16.dp))
        SheetBody("김순덕") {
            TextInput("이름", "김순덕", {})
            TextInput("전화번호", "010-1234-5678", {}, kind = FieldKind.Phone)
            BigButton("저장", Modifier.fillMaxWidth()) {}
            BigButton("지우기", Modifier.fillMaxWidth(), kind = ButtonKind.Danger) {}
        }
    }
}

/** 예시: 첫 화면 (작업 6 에서 실제 화면으로 옮긴다) */
@Composable
fun ExampleHome() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 24.dp)) {
        TopBar(null) { IconBtn(Ic.settings, "설정") {} }
        ScreenTitle("비상연락망", sub = "연락이 안 되는 사람을 누르세요")
        Spacer(Modifier.height(8.dp))
        Notice("박정호님이 들어오려고 해요", body = "받아 주면 서로의 비상연락처를 볼 수 있어요") {
            BigButton("받아 주기", Modifier.fillMaxWidth()) {}
        }
        SectionLabel("연결된 사람")
        PersonRow("이순자", sub = "11월 17일에 확인", tone = 0) {}
        Divider(inset = true)
        PersonRow("최명자", flag = "확인한 지 오래됐어요", tone = 1) {}
        Divider(inset = true)
        PersonRow("김철수", sub = "2026년 추석에 확인", tone = 2) {}
        SectionLabel("내 비상연락처")
        PersonRow("김민준", sub = "3명 · 오늘 확인", me = true) {}
    }
}

/** 예시: 한 사람 화면 */
@Composable
fun ExamplePerson() {
    val p = LocalPalette.current
    Column(Modifier.fillMaxWidth().background(p.bg).padding(bottom = 24.dp)) {
        TopBar({})
        Row(Modifier.padding(horizontal = Space.screen), verticalAlignment = Alignment.CenterVertically) {
            NameMark("이순자", size = com.vizney.contact.ui.theme.Size.nameMarkLarge)
            Spacer(Modifier.width(16.dp))
            Column {
                Text("이순자", style = T.display)
                Text(formatPhone("01023451234"), style = T.phone, color = p.muted)
                Text("11월 17일에 확인", style = T.sub, color = p.muted)
            }
        }
        SectionLabel("비상연락처")
        ContactRow("박정호", "01023456789", org = "교회") {}
        Divider(inset = true)
        ContactRow("정미경", "01055558888", org = "이웃") {}
        Divider(inset = true)
        ContactRow("행복요양원", "0314567890", org = "돌보는 곳") {}
        SectionLabel("연결된 사람")
        ContactRow("김철수", "01077776666") {}
    }
}
