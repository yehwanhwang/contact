package com.vizney.sos.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.sos.ui.theme.Kakao
import com.vizney.sos.ui.theme.LocalPalette
import com.vizney.sos.ui.theme.T

// 부부 캘린더 native-app 의 Components.kt 에서 가져왔다. 누름 영역은 48dp 이상(안드로이드 권장)으로 키웠다.
// 높이는 heightIn(min) 으로 두어 폰 글자를 키우면 버튼도 함께 커진다.

@Composable
fun IconBtn(icon: ImageVector, label: String, tint: Color = LocalPalette.current.ink, size: Dp = 24.dp, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).clip(CircleShape).clickable(onClickLabel = label, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, contentDescription = label, tint = tint, modifier = Modifier.size(size)) }
}

/** 먹색 알약 버튼 (filled) 또는 테두리 알약 */
@Composable
fun Pill(text: String, filled: Boolean = false, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(999.dp)
    Box(
        modifier
            .heightIn(min = 48.dp)
            .clip(shape)
            .then(if (filled) Modifier.background(if (enabled) p.ink else p.faint) else Modifier.border(1.5.dp, if (enabled) p.ink else p.faint, shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 18.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.label, color = if (filled) p.onInk else if (enabled) p.ink else p.muted) }
}

/** 큰 버튼 (화면에서 할 일 하나) */
@Composable
fun BigButton(text: String, filled: Boolean = true, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(16.dp)
    Box(
        modifier
            .heightIn(min = 56.dp)
            .clip(shape)
            .then(if (filled) Modifier.background(if (enabled) p.ink else p.faint) else Modifier.border(1.5.dp, p.ink, shape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = T.sans(17.sp, FontWeight.Bold), color = if (filled) p.onInk else p.ink, textAlign = TextAlign.Center) }
}

/** 카카오 로그인 버튼: 카카오가 정한 노랑과 글자색. 앱에서 노랑은 여기에만 쓴다 */
@Composable
fun KakaoButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(12.dp)
    Row(
        modifier
            .heightIn(min = 56.dp)
            .clip(shape)
            .background(Kakao.container)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
    ) {
        Icon(Ic.kakao, contentDescription = null, tint = Color.Black, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(8.dp))
        Text(text, style = T.sans(17.sp, FontWeight.Bold), color = Kakao.label)
    }
}

@Composable
fun TopBar(onBack: (() -> Unit)?, title: String? = null, actions: @Composable RowScope.() -> Unit = {}) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) IconBtn(Ic.back, "뒤로", onClick = onBack) else Spacer(Modifier.width(16.dp))
        if (title != null) Text(title, style = T.sans(19.sp, FontWeight.Bold), modifier = Modifier.padding(start = 4.dp))
        Spacer(Modifier.weight(1f))
        Row(verticalAlignment = Alignment.CenterVertically, content = actions)
    }
}

@Composable
fun Divider(modifier: Modifier = Modifier, thick: Boolean = false) {
    val p = LocalPalette.current
    Box(modifier.fillMaxWidth().heightIn(min = if (thick) 1.5.dp else 1.dp).background(if (thick) p.ink else p.line))
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text, style = T.sans(14.sp, FontWeight.Bold, 0.04.sp), color = LocalPalette.current.ink, modifier = modifier)
}

@Composable
fun Empty(text: String, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(PaddingValues(vertical = 48.dp, horizontal = 24.dp)), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(text, style = T.body, color = LocalPalette.current.muted, textAlign = TextAlign.Center)
    }
}
