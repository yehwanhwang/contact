package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Size as GeoSize
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.text.font.FontWeight
import com.vizney.contact.ui.theme.Kakao
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Size
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 비상연락망 디자인 시스템 — 기본 부품
 *
 * 규칙
 *  - 누름 영역은 48dp 이상. 높이는 heightIn(min) 이라 폰 글자를 키우면 버튼도 함께 커진다(글자가 잘리지 않는다).
 *  - 키보드·스위치로 옮겨 다닐 때 초점은 먹색 2dp 테두리로 2dp 바깥에 그린다(tap).
 *  - 할 일 버튼(BigButton Primary)은 한 화면(창)에 하나만. 나머지는 Secondary.
 *  - 다른 화면을 여는 버튼의 글자는 그 화면의 제목과 같게 쓴다('연락처 넣기', '연결하기').
 *  - 아이콘만 있는 버튼에는 꼭 label(화면 읽기 이름)을 단다.
 */

/** 누를 수 있는 것에 쓰는 공통 수식어: 모양대로 깎고, 초점 테두리를 그리고, 누르면 onClick */
@Composable
fun Modifier.tap(
    shape: Shape,
    enabled: Boolean = true,
    role: Role? = Role.Button,
    label: String? = null,
    selected: Boolean? = null,
    onClick: () -> Unit,
): Modifier {
    val ink = LocalPalette.current.ink
    var focused by remember { mutableStateOf(false) }
    return this
        .drawWithContent {
            drawContent()
            if (focused) {
                val gap = 4.dp.toPx()
                val outline = shape.createOutline(GeoSize(size.width + gap * 2, size.height + gap * 2), layoutDirection, this)
                translate(-gap, -gap) { drawOutline(outline, ink, style = Stroke(2.dp.toPx())) }
            }
        }
        .onFocusChanged { focused = it.isFocused }
        .clip(shape)
        .then(
            if (selected != null) Modifier.selectable(selected = selected, enabled = enabled, role = role, onClick = onClick)
            else Modifier.clickable(enabled = enabled, role = role, onClickLabel = label, onClick = onClick),
        )
}

// ── 버튼 ─────────────────────────────────────────────────────────────────────

enum class ButtonKind {
    /** 그 화면의 할 일 하나: 먹색 면 */
    Primary,
    /** 나머지: 1.5dp 먹색 테두리 */
    Secondary,
    /** 지우기·나가기: 빨간 테두리와 빨간 글자 */
    Danger,
}

/** 큰 버튼 (높이 54dp 이상, 폭은 부르는 쪽이 정한다. 보통 fillMaxWidth) */
@Composable
fun BigButton(
    text: String,
    modifier: Modifier = Modifier,
    kind: ButtonKind = ButtonKind.Primary,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val p = LocalPalette.current
    val shape = Shapes.button
    val (bg, fg, edge) = when {
        !enabled -> Triple(p.soft, p.muted, null)
        kind == ButtonKind.Primary -> Triple(p.ink, p.onInk, null)
        kind == ButtonKind.Danger -> Triple(Color.Transparent, p.red, p.red)
        else -> Triple(Color.Transparent, p.ink, p.ink)
    }
    Box(
        modifier
            .heightIn(min = Size.bigButton)
            .tap(shape, enabled = enabled, onClick = onClick)
            .background(bg)
            .then(if (edge != null) Modifier.border(1.5.dp, edge, shape) else Modifier)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.button, color = fg, textAlign = TextAlign.Center) }
}

/** 알약 버튼 (머리줄의 작은 일). filled 면 먹색, 아니면 테두리 */
@Composable
fun Pill(
    text: String,
    filled: Boolean = false,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val p = LocalPalette.current
    val shape = Shapes.pill
    val fg = when { !enabled -> p.muted; filled -> p.onInk; else -> p.ink }
    Row(
        modifier
            .heightIn(min = Size.touch)
            .tap(shape, enabled = enabled, onClick = onClick)
            .then(
                when {
                    !enabled -> Modifier.background(p.soft)
                    filled -> Modifier.background(p.ink)
                    else -> Modifier.border(1.5.dp, p.ink, shape)
                },
            )
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
        }
        Text(text, style = T.label, color = fg)
    }
}

/** 아이콘 버튼 (48dp 동그라미 누름 영역). label 은 화면 읽기 이름 */
@Composable
fun IconBtn(icon: ImageVector, label: String, tint: Color = LocalPalette.current.ink, size: Dp = 24.dp, onClick: () -> Unit) {
    Box(
        Modifier.size(Size.touch).tap(CircleShape, label = label, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(size)) }
}

/** 카카오 로그인 버튼: 카카오가 정한 노랑과 글자색. 앱에서 노랑은 여기에만 쓴다 */
@Composable
fun KakaoButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier
            .heightIn(min = Size.bigButton)
            .tap(shape, enabled = enabled, onClick = onClick)
            .background(Kakao.container)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        Icon(Ic.kakao, contentDescription = null, tint = Color.Black, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, style = T.button, color = Kakao.label)
    }
}

/** 고르기 칩(소속 등). 고른 것은 먹색 면, 안 고른 것은 1.5dp 먹색 테두리 */
@Composable
fun Chip(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = Shapes.pill
    Box(
        modifier
            .heightIn(min = Size.touch)
            .tap(shape, role = Role.RadioButton, selected = selected, onClick = onClick)
            .then(if (selected) Modifier.background(p.ink) else Modifier.border(1.5.dp, p.ink, shape))
            .padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.label, color = if (selected) p.onInk else p.ink) }
}

/** 화면 아래 버튼 칸 (할 일 버튼 하나 + 보조 버튼) */
@Composable
fun BottomActions(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = Space.screen, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(Space.buttonGap),
        content = content,
    )
}

// ── 머리와 묶음 ───────────────────────────────────────────────────────────────

@Composable
fun TopBar(onBack: (() -> Unit)?, title: String? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) IconBtn(Ic.back, "뒤로", onClick = onBack) else Spacer(Modifier.width(16.dp))
        if (title != null) Text(title, style = T.header, modifier = Modifier.padding(start = 4.dp).weight(1f).semantics { heading() })
        else Spacer(Modifier.weight(1f))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), content = actions)
    }
}

/** 화면 제목(30sp, 800). sub 는 제목 아래 한 줄 안내 */
@Composable
fun ScreenTitle(text: String, modifier: Modifier = Modifier, sub: String? = null) {
    Column(modifier.fillMaxWidth().padding(start = Space.screen, end = Space.screen, top = 10.dp, bottom = 6.dp)) {
        Text(text, style = T.title, modifier = Modifier.semantics { heading() })
        if (sub != null) Text(sub, style = T.sub, color = LocalPalette.current.muted, modifier = Modifier.padding(top = 6.dp))
    }
}

/** 섹션 라벨. 카드 대신 이 머리글과 1px 선으로 묶는다 */
@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(
        text, style = T.section, color = LocalPalette.current.ink,
        modifier = modifier.padding(start = Space.screen, end = Space.screen, top = Space.sectionTop, bottom = Space.sectionBottom).semantics { heading() },
    )
}

/** 1px 줄 사이 선. inset 이면 좌우 20dp 안쪽으로 */
@Composable
fun Divider(modifier: Modifier = Modifier, thick: Boolean = false, inset: Boolean = false) {
    val p = LocalPalette.current
    Box(
        modifier.fillMaxWidth()
            .then(if (inset) Modifier.padding(horizontal = Space.screen) else Modifier)
            .height(if (thick) 1.5.dp else 1.dp)
            .background(if (thick) p.ink else p.line),
    )
}

/**
 * 지금 볼 것 블록 (받아 줄 사람, 명절 점검). soft 바탕에 테두리 없음.
 * 제목 → 글 → 버튼 순서. 버튼은 content 로 넣는다.
 */
@Composable
fun Notice(title: String, modifier: Modifier = Modifier, body: String? = null, content: @Composable ColumnScope.() -> Unit = {}) {
    val p = LocalPalette.current
    Column(
        modifier.fillMaxWidth().padding(horizontal = Space.screen).clip(Shapes.block).background(p.soft).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(title, style = T.bodyBold, modifier = Modifier.semantics { heading() })
        if (body != null) Text(body, style = T.sub, color = p.muted)
        content()
    }
}

/** 빨간 점 + 굵은 글자. '확인한 지 오래됐어요'처럼 눈여겨볼 상태 */
@Composable
fun Flag(text: String, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(p.dot))
        Spacer(Modifier.width(6.dp))
        Text(text, style = T.label, color = p.ink)
    }
}

/** 알림 배지 (빨강, 숫자). 글자와 바탕 4.5:1 이상이 되게 red 바탕에 onInk 글자 */
@Composable
fun Badge(count: Int, modifier: Modifier = Modifier) {
    if (count <= 0) return
    val p = LocalPalette.current
    Box(
        modifier.heightIn(min = 20.dp).widthIn(min = 20.dp).clip(RoundedCornerShape(10.dp)).background(p.red).padding(horizontal = 6.dp),
        contentAlignment = Alignment.Center,
    ) { Text(if (count > 99) "99+" else "$count", style = T.num(12.sp, FontWeight.Bold), color = p.onInk) }
}

@Composable
fun Empty(text: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(PaddingValues(vertical = 48.dp, horizontal = 24.dp)), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text, style = T.body, color = LocalPalette.current.muted, textAlign = TextAlign.Center)
    }
}

/** 불러오는 중. 0.6초가 넘을 때만 보이게 부르는 쪽에서 늦춘다(웹과 같다) */
@Composable
fun Loading(modifier: Modifier = Modifier, text: String = "불러오는 중") {
    val p = LocalPalette.current
    Column(modifier.fillMaxWidth().padding(vertical = 48.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        CircularProgressIndicator(color = p.ink, trackColor = p.line, strokeWidth = 2.5.dp, modifier = Modifier.size(28.dp).clearAndSetSemantics { })
        Spacer(Modifier.height(12.dp))
        Text(text, style = T.sub, color = p.muted)
    }
}
