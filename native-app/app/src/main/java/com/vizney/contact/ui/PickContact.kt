package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.vizney.contact.data.addedText
import com.vizney.contact.ui.theme.Space
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.vizney.contact.data.PickOutcome
import com.vizney.contact.data.decidePick
import com.vizney.contact.device.rememberPhonePicker
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.T

// '연락처 넣기' 화면의 맨 위에 두는 고르기 버튼과 설명. 화면(작업 6)이 이 함수를 놓기만 하면 된다.
// 한 분을 누르면 바로 들어간다(웹과 같이 한 번 더 묻지 않는다). 어디 분인지는 목록에서 줄을 눌러 적는다.

/**
 * @param existing 이미 넣은 번호(저장 형식). 같은 번호는 넣지 않는다
 * @param count 지금 넣은 수(20명이 차면 넣지 않는다)
 * @param onAdd 고른 분을 넣는다(화면과 사본에 먼저, 서버는 뒤에서). 이름이 없으면 번호가 이름 자리에 온다
 * @param say 아래 알림 한 줄
 * @param openManual 직접 적는 칸을 펼친다(연락처 화면이 없는 폰)
 */
@Composable
fun PickFromPhone(
    existing: Collection<String>,
    count: Int,
    onAdd: (name: String, phone: String) -> Unit,
    say: (String) -> Unit,
    openManual: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = LocalPalette.current
    val pick = rememberPhonePicker { result ->
        when (val o = decidePick(result, existing, count)) {
            is PickOutcome.Add -> onAdd(o.name, o.phone)
            is PickOutcome.Tell -> {
                say(o.text)
                if (o.openManual) openManual()
            }
            PickOutcome.Quiet -> Unit
        }
    }
    Column(modifier.fillMaxWidth()) {
        BigButton("폰 연락처에서 고르기", Modifier.fillMaxWidth(), onClick = pick)
        Spacer(Modifier.height(12.dp))
        Text("넣을 분을 한 번 누르면 바로 들어가요. 더 넣으려면 다시 눌러 주세요.", style = T.body, color = p.ink)
        Spacer(Modifier.height(6.dp))
        Text("고른 분의 이름과 번호만 넘어와요. 폰 연락처 전체를 가져가지 않아요.", style = T.small, color = p.muted)
    }
}

/**
 * 연락처 고르기 시험: '연락처 넣기' 화면(작업 6)이 생기기 전에 미리 보기 앱에서 폰의 연락처 앱이 어떻게 뜨는지 보는 자리.
 * 고른 분은 이 화면에만 보이고 서버에 넣지 않는다.
 */
@Composable
fun PickTrial(onBack: () -> Unit) {
    val p = LocalPalette.current
    val picked = remember { mutableStateListOf<Pair<String, String>>() }
    var note by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxWidth().background(p.bg).verticalScroll(rememberScrollState())) {
        TopBar(onBack, "연락처 고르기 시험")
        Column(Modifier.padding(horizontal = Space.screen)) {
            Text("여기서 고른 분은 넣지 않아요. 폰의 연락처 화면이 잘 뜨는지만 봐요.", style = T.sub, color = p.muted)
            Spacer(Modifier.height(16.dp))
            PickFromPhone(
                existing = picked.map { it.second },
                count = picked.size,
                onAdd = { name, phone -> picked.add(name to phone); note = addedText(name) },
                say = { note = it },
                openManual = {},
            )
            note?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, style = T.bodyBold, color = p.ink, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
            Spacer(Modifier.height(16.dp))
        }
        picked.forEach { (name, phone) ->
            ContactRow(name, phone, action = RowAction.Edit) {}
            Divider(inset = true)
        }
    }
}
