package com.vizney.sos.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.sos.data.PickOutcome
import com.vizney.sos.data.decidePick
import com.vizney.sos.device.rememberPhonePicker
import com.vizney.sos.ui.theme.LocalPalette
import com.vizney.sos.ui.theme.T

// '연락처 넣기' 화면의 맨 위에 두는 고르기 버튼과 설명. 화면(작업 6)이 이 함수를 놓기만 하면 된다.
// 한 분을 누르면 바로 들어간다(웹과 같이 한 번 더 묻지 않는다). 어디 분인지는 목록에서 줄을 눌러 적는다.

/** 연락처 책 모양(24×24). 공용 아이콘(Ic)에 옮겨도 된다 */
private val contactsIcon: ImageVector = ImageVector.Builder("contacts", 24.dp, 24.dp, 24f, 24f).apply {
    for (d in listOf(
        "M6,3 h12 a2,2 0 0,1 2,2 v14 a2,2 0 0,1 -2,2 h-12 a2,2 0 0,1 -2,-2 v-14 a2,2 0 0,1 2,-2z",
        "M12,11 m-3,0 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0",
        "M8,17 c0.8,-1.6 2.3,-2.5 4,-2.5 s3.2,0.9 4,2.5",
        "M2,8 h2 M2,12 h2 M2,16 h2",
    )) addPath(
        pathData = PathParser().parsePathString(d).toNodes(),
        stroke = SolidColor(Color.Black), strokeLineWidth = 2f,
        strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
    )
}.build()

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
        val shape = RoundedCornerShape(16.dp)
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 64.dp)
                .clip(shape)
                .background(p.ink)
                .clickable(role = Role.Button, onClick = pick)
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
        ) {
            Icon(contactsIcon, contentDescription = null, tint = p.onInk, modifier = Modifier.size(24.dp))
            Spacer(Modifier.width(10.dp))
            Text("폰 연락처에서 고르기", style = T.sans(18.sp, FontWeight.Bold), color = p.onInk)
        }
        Spacer(Modifier.height(12.dp))
        Text("넣을 분을 한 번 누르면 바로 들어가요. 더 넣으려면 다시 눌러 주세요.", style = T.body)
        Spacer(Modifier.height(6.dp))
        Text("고른 분의 이름과 번호만 넘어와요. 폰 연락처 전체를 가져가지 않아요.", style = T.small, color = p.muted)
    }
}
