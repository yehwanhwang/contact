package com.vizney.contact.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.contact.data.formatPhone
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Size
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 비상연락망 디자인 시스템 — 사람과 연락처 줄
 *
 *  - 부가 정보(소속, 전화번호)는 늘 이름 아래 줄에 둔다. 이름과 같은 높이에 따로 두지 않는다.
 *  - 줄 전체가 누름 영역이다. 오른쪽의 '전화'·화살표는 무엇이 되는지 알려 주는 표시다.
 *  - 이름 칸(NameMark)은 흑백: 나는 먹색 면, 다른 사람은 1.5dp 테두리. 사람의 색은 줄 왼쪽 4dp 막대로만.
 *  - 글자를 키우거나 화면이 좁아지면 이름과 번호에 자리를 먼저 준다(웹의 em 기준과 같다).
 *      폭 < 18.75em: 이름 칸을 숨기고 '전화'는 아이콘만.
 *      폭 < 15em   : '전화'를 이름과 번호 아래로 내린다.
 *  - 화면 읽기 이름은 보이는 글자 차례대로: '최명자 교회 010-1111-2222 전화', '김순덕 고치기, 교회, 010-1234-5678'.
 */

/** 줄이 어느 폭 단계인지. em = 본문 17sp 가 지금 폰 글자 크기에서 차지하는 폭 */
enum class RowFit { Wide, Narrow, Tight }

@Composable
private fun fitOf(maxWidth: Dp): RowFit {
    val em = with(LocalDensity.current) { 17.sp.toDp() }
    return when {
        maxWidth < em * 15f -> RowFit.Tight
        maxWidth < em * 18.75f -> RowFit.Narrow
        else -> RowFit.Wide
    }
}

/** 이름 칸: 이름 두 글자(성 빼고). 화면 읽기에서는 숨긴다(줄이 이름을 읽는다) */
@Composable
fun NameMark(name: String, me: Boolean = false, size: Dp = Size.nameMark) {
    val p = LocalPalette.current
    Box(
        Modifier.size(size).clip(CircleShape)
            .then(if (me) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.ink, CircleShape))
            .clearAndSetSemantics { },
        contentAlignment = Alignment.Center,
    ) {
        val text = initials(name)
        val ratio = if (text.length > 1) 0.34f else 0.42f
        // 칸은 dp 라 커지지 않으므로 글자도 폰 글자 크기를 따라 키우지 않는다(화면 읽기에서는 숨긴 장식이다)
        val scale = LocalDensity.current.fontScale
        Text(text, style = T.sans((size.value * ratio / scale).sp, FontWeight.Bold, lineHeight = 1.em), color = if (me) p.onInk else p.ink, maxLines = 1)
    }
}

/** 사람의 색 막대 (줄 왼쪽, 세로). tone 은 0~5(웹 toneOf 의 t1~t6), null 이면 그리지 않는다(나) */
@Composable
fun PersonBar(tone: Int?, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Box(
        modifier.width(Size.bar).fillMaxHeight().clip(Shapes.bar)
            .background(if (tone == null) Color.Transparent else p.tones[tone.mod(p.tones.size)]),
    )
}

/**
 * 사람 줄 (첫 화면의 연결된 사람, 설정의 연결).
 * @param sub 이름 아래 한 줄(예: '11월 17일에 확인')
 * @param flag sub 대신 빨간 점과 함께 보일 상태(예: '확인한 지 오래됐어요')
 */
@Composable
fun PersonRow(
    name: String,
    modifier: Modifier = Modifier,
    sub: String? = null,
    flag: String? = null,
    tone: Int? = null,
    me: Boolean = false,
    onClick: () -> Unit,
) {
    val p = LocalPalette.current
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val fit = fitOf(maxWidth)
        Row(
            Modifier.fillMaxWidth().height(IntrinsicSize.Min).heightIn(min = Size.row)
                .tap(RectangleShape, onClick = onClick)
                .padding(end = Space.screen),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            PersonBar(tone, Modifier.padding(vertical = 10.dp))
            Spacer(Modifier.width(Space.screen - Size.bar))
            if (fit == RowFit.Wide) {
                NameMark(name, me)
                Spacer(Modifier.width(Space.rowGap))
            }
            Column(Modifier.weight(1f).padding(vertical = Space.rowY)) {
                Text(name, style = T.rowTitle)
                when {
                    flag != null -> Flag(flag, Modifier.padding(top = 2.dp))
                    sub != null -> Text(sub, style = T.sub, color = p.muted, modifier = Modifier.padding(top = 2.dp))
                }
            }
            if (fit != RowFit.Tight) Icon(Ic.chevron, contentDescription = null, tint = p.muted, modifier = Modifier.size(20.dp))
        }
    }
}

enum class RowAction {
    /** 연결된 사람의 비상연락처: 누르면 전화 앱 */
    Call,
    /** 내 비상연락처: 누르면 고치는 창 */
    Edit,
}

/**
 * 비상연락처 줄. 이름 아래에 소속과 전화번호.
 * @param phone 저장 형식(숫자만). 보일 때는 formatPhone 으로 하이픈을 넣는다
 * @param enabled false 면 누를 수 없다(서버가 아직 id 를 돌려주지 않은 줄)
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ContactRow(
    name: String,
    phone: String,
    modifier: Modifier = Modifier,
    org: String? = null,
    action: RowAction = RowAction.Call,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val p = LocalPalette.current
    val shown = formatPhone(phone)
    val spoken = when (action) {
        RowAction.Call -> listOfNotNull(name, org, shown, "전화").joinToString(" ")
        RowAction.Edit -> listOfNotNull("$name 고치기", org, shown).joinToString(", ")
    }
    BoxWithConstraints(modifier.fillMaxWidth()) {
        val fit = fitOf(maxWidth)
        Column(
            Modifier.fillMaxWidth().heightIn(min = Size.row)
                .tap(RectangleShape, enabled = enabled, onClick = onClick)
                .clearAndSetSemantics { contentDescription = spoken }
                .padding(horizontal = Space.screen, vertical = Space.rowY),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(name, style = T.rowTitle, color = if (enabled) p.ink else p.muted)
                    FlowRow(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (!org.isNullOrBlank()) Text(org, style = T.sub, color = p.muted)
                        Text(shown, style = T.phone, color = p.muted)
                    }
                }
                if (fit != RowFit.Tight) {
                    Spacer(Modifier.width(12.dp))
                    when (action) {
                        RowAction.Call -> CallMark(iconOnly = fit == RowFit.Narrow)
                        RowAction.Edit -> Icon(Ic.chevron, contentDescription = null, tint = p.muted, modifier = Modifier.size(20.dp))
                    }
                }
            }
            if (fit == RowFit.Tight && action == RowAction.Call) CallMark(iconOnly = false, modifier = Modifier.padding(top = 8.dp))
        }
    }
}

/** '전화' 표시: 먹색 알약(아이콘 + 글자). 줄이 누름 영역이라 따로 누르지 않는다 */
@Composable
fun CallMark(iconOnly: Boolean = false, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Row(
        modifier.heightIn(min = 40.dp).clip(Shapes.pill).background(p.ink)
            .padding(horizontal = if (iconOnly) 10.dp else 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Ic.phone, contentDescription = null, tint = p.onInk, modifier = Modifier.size(18.dp))
        if (!iconOnly) {
            Spacer(Modifier.width(6.dp))
            Text("전화", style = T.label, color = p.onInk)
        }
    }
}

enum class StepState {
    /** 다음 할 일: 먹색 번호 */
    Next,
    /** 가족을 기다리는 일: 테두리 번호 + '기다리는 중' */
    Waiting,
    /** 그다음 일: 테두리 번호 */
    Later,
}

/** 시작하기의 일(차례 번호 1·2). 다 한 일은 그리지 않는다 */
@Composable
fun StepRow(number: Int, title: String, modifier: Modifier = Modifier, state: StepState = StepState.Later, note: String? = null, onClick: (() -> Unit)? = null) {
    val p = LocalPalette.current
    Row(
        modifier.fillMaxWidth().heightIn(min = Size.row)
            .then(if (onClick != null) Modifier.tap(RectangleShape, onClick = onClick) else Modifier)
            .semantics(mergeDescendants = true) { }
            .padding(horizontal = Space.screen, vertical = Space.rowY),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val next = state == StepState.Next
        Box(
            Modifier.size(32.dp).clip(CircleShape)
                .then(if (next) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.ink, CircleShape)),
            contentAlignment = Alignment.Center,
        ) { Text("$number", style = T.num(15.sp, FontWeight.Bold), color = if (next) p.onInk else p.ink) }
        Spacer(Modifier.width(Space.rowGap))
        Column(Modifier.weight(1f)) {
            Text(title, style = T.rowTitle)
            val line = note ?: if (state == StepState.Waiting) "기다리는 중이에요" else null
            if (line != null) Text(line, style = T.sub, color = p.muted, modifier = Modifier.padding(top = 2.dp))
        }
        if (onClick != null) Icon(Ic.chevron, contentDescription = null, tint = p.muted, modifier = Modifier.size(20.dp))
    }
}

/** 전화 앱을 그 번호로 연다(전화 권한 없이, 사람이 통화 버튼을 누른다) */
fun Context.dial(phone: String) {
    startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
