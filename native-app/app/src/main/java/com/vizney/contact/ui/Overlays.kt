package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 비상연락망 디자인 시스템 — 창
 *
 *  - 화면에는 줄만 두고, 일(받아 주기, 연락처 고치기, 나가기)은 아래에서 올라오는 창(Sheet)에서 한다.
 *  - 폰의 뒤로 버튼은 창만 닫는다(ModalBottomSheet 가 해 준다).
 *  - 되돌릴 수 없는 일(지우기, 나가기, 내보내기)만 확인 창(ConfirmDialog)을 거친다.
 *  - 그림자 없이 bg 바탕, 1px line 둘레. 뒤를 덮는 막은 어둡게.
 *  - 창의 버튼은 위아래로 쌓는다(글자를 키워도 잘리지 않게). 위가 할 일, 아래가 취소.
 */

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(title: String, onDismiss: () -> Unit, content: @Composable ColumnScope.() -> Unit) {
    val p = LocalPalette.current
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = Shapes.sheet,
        containerColor = p.bg,
        contentColor = p.ink,
        tonalElevation = 0.dp,
        scrimColor = Color.Black.copy(alpha = if (p.dark) 0.7f else 0.45f),
        dragHandle = null,
    ) {
        SheetBody(title, Modifier.navigationBarsPadding(), content)
    }
}

/** 창의 생김새(손잡이, 제목, 내용). Sheet 와 디자인 보기 화면이 함께 쓴다 */
@Composable
fun SheetBody(title: String, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val p = LocalPalette.current
    Column(
        modifier.fillMaxWidth().border(1.dp, p.line, Shapes.sheet).clip(Shapes.sheet).background(p.bg)
            .padding(bottom = 16.dp),
    ) {
        Box(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 10.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(32.dp, 4.dp).clip(Shapes.pill).background(p.line))
        }
        Text(title, style = T.header, modifier = Modifier.padding(horizontal = Space.form).padding(bottom = 12.dp).semantics { heading() })
        Column(Modifier.padding(horizontal = Space.form), verticalArrangement = Arrangement.spacedBy(Space.buttonGap), content = content)
    }
}

/**
 * 확인 창. danger 면 할 일 버튼이 빨간 테두리(지우기·나가기).
 * 버튼 글자는 동사로 끝낸다: '지우기', '나가기'. '확인'은 쓰지 않는다.
 */
@Composable
fun ConfirmDialog(
    title: String,
    body: String?,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    danger: Boolean = false,
    cancelLabel: String = "취소",
) {
    Dialog(onDismissRequest = onDismiss) {
        ConfirmBody(title, body, confirmLabel, onConfirm, onDismiss, danger, cancelLabel)
    }
}

@Composable
fun ConfirmBody(
    title: String,
    body: String?,
    confirmLabel: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    danger: Boolean = false,
    cancelLabel: String = "취소",
    modifier: Modifier = Modifier,
) {
    val p = LocalPalette.current
    val shape = RoundedCornerShape(20.dp)
    Column(
        modifier.fillMaxWidth().border(1.dp, p.line, shape).clip(shape).background(p.bg).padding(24.dp),
    ) {
        Text(title, style = T.header, modifier = Modifier.semantics { heading() })
        if (body != null) Text(body, style = T.body, color = p.muted, modifier = Modifier.padding(top = 8.dp))
        Spacer(Modifier.size(20.dp))
        BigButton(confirmLabel, Modifier.fillMaxWidth(), kind = if (danger) ButtonKind.Danger else ButtonKind.Primary, onClick = onConfirm)
        Spacer(Modifier.size(Space.buttonGap))
        BigButton(cancelLabel, Modifier.fillMaxWidth(), kind = ButtonKind.Secondary, onClick = onDismiss)
    }
}
