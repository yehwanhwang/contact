package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 아래 탭 4개: 사람 · 정리 · 통계 · 비상 (연락처 앱 기획안).
 *  - 사람·정리·통계는 로그인 없이 쓴다. 카카오 로그인은 비상 탭에서만 묻는다.
 *  - 고른 탭은 아이콘 뒤 먹색 알약 + 굵은 글자. 색만으로 가르지 않는다.
 *  - 탭 하나의 누름 영역은 높이 64dp 이상, 글자가 커지면 함께 커진다.
 */

enum class HomeTab(val label: String, val icon: ImageVector) {
    People("사람", Ic.people),
    Tidy("정리", Ic.tidy),
    Stats("통계", Ic.stats),
    Sos("비상", Ic.sos),
}

@Composable
fun TabBar(current: HomeTab, onSelect: (HomeTab) -> Unit, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Column(modifier.fillMaxWidth().background(p.bg)) {
        Divider()
        Row(Modifier.fillMaxWidth().selectableGroup()) {
            HomeTab.entries.forEach { tab ->
                val selected = tab == current
                Column(
                    Modifier.weight(1f).heightIn(min = 64.dp)
                        .tap(RectangleShape, role = Role.Tab, selected = selected) { onSelect(tab) }
                        .padding(vertical = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Box(
                        Modifier.clip(Shapes.pill).background(if (selected) p.ink else p.bg).padding(horizontal = 16.dp, vertical = 4.dp),
                        contentAlignment = Alignment.Center,
                    ) { Icon(tab.icon, contentDescription = null, tint = if (selected) p.onInk else p.muted, modifier = Modifier.size(24.dp)) }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        tab.label,
                        style = if (selected) T.label else T.label.copy(fontWeight = FontWeight.Medium),
                        color = if (selected) p.ink else p.muted,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
}

/** 아직 만드는 중인 탭(정리·통계) */
@Composable
fun SoonTab(title: String, body: String) {
    val p = LocalPalette.current
    Column(Modifier.fillMaxSize().background(p.bg).verticalScroll(rememberScrollState())) {
        ScreenTitle(title)
        Text(body, style = T.body, modifier = Modifier.padding(horizontal = Space.screen, vertical = 12.dp))
        Text("지금 만들고 있어요.", style = T.sub, color = p.muted, modifier = Modifier.padding(horizontal = Space.screen))
    }
}

@Composable
fun ExampleTabBar() {
    Column {
        HomeTab.entries.forEach { TabBar(it, {}) }
    }
}
