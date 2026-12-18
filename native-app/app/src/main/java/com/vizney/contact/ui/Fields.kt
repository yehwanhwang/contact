package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.Shapes
import com.vizney.contact.ui.theme.Space
import com.vizney.contact.ui.theme.T

/*
 * 비상연락망 디자인 시스템 — 입력 칸과 알림
 *
 *  - 칸 이름은 칸 위에 늘 보인다(빈 칸 안내 글자만으로 무엇을 적는지 알리지 않는다).
 *  - 둘레는 1.5dp 먹색(바탕과 3:1 이상). 적는 중에는 2.5dp, 잘못 적었으면 빨강 2dp.
 *  - 잘못 적은 까닭은 그 칸 바로 아래에 적고, 화면 읽기도 칸과 함께 읽는다(semantics error).
 *  - 전화번호는 숫자 글꼴(Inter Tight)로 적는다.
 */

enum class FieldKind { Text, Name, Phone }

@Composable
fun TextInput(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    kind: FieldKind = FieldKind.Text,
    placeholder: String? = null,
    help: String? = null,
    error: String? = null,
    imeAction: ImeAction = ImeAction.Done,
    onIme: () -> Unit = {},
) {
    val p = LocalPalette.current
    var focused by remember { mutableStateOf(false) }
    val style = (if (kind == FieldKind.Phone) T.num(18.sp) else T.body).copy(color = p.ink)
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = modifier.fillMaxWidth()
            .onFocusChanged { focused = it.isFocused }
            .semantics { if (error != null) error(error) },
        textStyle = style,
        singleLine = true,
        cursorBrush = SolidColor(p.ink),
        keyboardOptions = KeyboardOptions(
            keyboardType = when (kind) { FieldKind.Phone -> KeyboardType.Phone; else -> KeyboardType.Text },
            imeAction = imeAction,
        ),
        keyboardActions = KeyboardActions(onAny = { onIme() }),
        decorationBox = { inner ->
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(label, style = T.label, color = p.ink)
                val edge = when { error != null -> p.red; else -> p.ink }
                val width = when { error != null -> 2.dp; focused -> 2.5.dp; else -> 1.5.dp }
                Box(
                    Modifier.fillMaxWidth().heightIn(min = 52.dp).clip(Shapes.field)
                        .border(width, edge, Shapes.field)
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    if (value.isEmpty() && placeholder != null) Text(placeholder, style = style, color = p.muted)
                    inner()
                }
                when {
                    error != null -> Text(error, style = T.sub, color = p.red)
                    help != null -> Text(help, style = T.sub, color = p.muted)
                }
            }
        },
    )
}

/**
 * 알림(잠깐 뜨는 한 줄). 먹색 상자에 onInk 글자, 화면 아래에 한 번에 하나.
 * Scaffold(snackbarHost = { Toasts(state) }) 로 쓰고 state.showSnackbar("…") 로 띄운다.
 * 화면 읽기는 Snackbar 를 저절로 읽어 준다.
 */
@Composable
fun Toasts(state: SnackbarHostState, modifier: Modifier = Modifier) {
    SnackbarHost(state, modifier) { data -> ToastBox(data.visuals.message) }
}

@Composable
fun ToastBox(message: String, modifier: Modifier = Modifier) {
    val p = LocalPalette.current
    Box(
        modifier.padding(horizontal = Space.screen, vertical = 12.dp).fillMaxWidth()
            .clip(Shapes.toast).background(p.ink).padding(horizontal = 18.dp, vertical = 14.dp),
    ) { Text(message, style = T.sub, color = p.onInk) }
}
