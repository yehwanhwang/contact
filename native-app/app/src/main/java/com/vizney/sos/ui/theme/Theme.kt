package com.vizney.sos.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.sos.R

/**
 * 흑백 에디토리얼 (부부 캘린더 native-app 의 Theme.kt 와 같은 값).
 * 흰색·먹색만 쓰고, 노랑은 카카오 버튼에만, 빨강은 지우기·나가기에만 쓴다.
 * 밝기는 폰 설정을 따르고(isSystemInDarkTheme), 글자는 sp 라 폰 글자 크기를 따른다.
 */
@Immutable
data class Palette(
    val bg: Color,
    val ink: Color,
    /** 보조 글씨 (바탕과 4.5:1 이상) */
    val muted: Color,
    /** 꺼진 것 (글씨로 쓰지 않는다) */
    val faint: Color,
    val line: Color,
    val soft: Color,
    val red: Color,
    /** 먹색 위 글씨 (반전) */
    val onInk: Color,
    val dark: Boolean,
)

val LightPalette = Palette(Color(0xFFFFFFFF), Color(0xFF111111), Color(0xFF6B6B6B), Color(0xFFB8B8B8), Color(0xFFECECEC), Color(0xFFF2F2F2), Color(0xFFD13438), Color(0xFFFFFFFF), false)
val DarkPalette = Palette(Color(0xFF0B0B0B), Color(0xFFF5F5F5), Color(0xFFA3A3A3), Color(0xFF555555), Color(0xFF242424), Color(0xFF1C1C1C), Color(0xFFFF6369), Color(0xFF0B0B0B), true)

/** 카카오가 정한 로그인 버튼 색 (밝기와 상관없이 같다) */
object Kakao {
    val container = Color(0xFFFEE500)
    val label = Color(0xD9000000)
}

val LocalPalette = staticCompositionLocalOf { LightPalette }

val Pretendard = FontFamily(
    Font(R.font.pretendard_regular, FontWeight.Normal),
    Font(R.font.pretendard_medium, FontWeight.Medium),
    Font(R.font.pretendard_bold, FontWeight.Bold),
    Font(R.font.pretendard_extrabold, FontWeight.ExtraBold),
)

/** 숫자(전화번호, 날짜)용 */
@OptIn(ExperimentalTextApi::class)
val InterTight = FontFamily(
    listOf(500, 600, 700, 800).map { w ->
        Font(R.font.inter_tight, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

object T {
    fun sans(size: TextUnit, weight: FontWeight = FontWeight.Normal, spacing: TextUnit = 0.sp) =
        TextStyle(fontFamily = Pretendard, fontSize = size, fontWeight = weight, letterSpacing = spacing)

    fun num(size: TextUnit, weight: FontWeight = FontWeight.SemiBold, spacing: TextUnit = 0.sp) =
        TextStyle(fontFamily = InterTight, fontSize = size, fontWeight = weight, letterSpacing = spacing)

    // 어르신도 읽게 웹(본문 17px)과 같은 크기를 기본으로 둔다
    val title = sans(28.sp, FontWeight.ExtraBold, (-0.02).em)
    val body = sans(17.sp)
    val bodyBold = sans(17.sp, FontWeight.Bold)
    val small = sans(14.sp)
    val label = sans(15.sp, FontWeight.Bold)
}

@Composable
fun SosTheme(content: @Composable () -> Unit) {
    val dark = isSystemInDarkTheme()
    val p = if (dark) DarkPalette else LightPalette
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.ink, onPrimary = p.onInk, background = p.bg, onBackground = p.ink,
        surface = p.bg, onSurface = p.ink, surfaceVariant = p.soft, onSurfaceVariant = p.muted,
        secondary = p.ink, onSecondary = p.onInk, error = p.red, outline = p.line,
        surfaceContainer = p.bg, surfaceContainerHigh = p.bg, surfaceContainerHighest = p.soft, surfaceContainerLow = p.bg,
        primaryContainer = p.soft, onPrimaryContainer = p.ink, secondaryContainer = p.soft, onSecondaryContainer = p.ink,
        tertiary = p.ink,
    )
    CompositionLocalProvider(LocalPalette provides p) {
        MaterialTheme(colorScheme = scheme) {
            CompositionLocalProvider(
                LocalContentColor provides p.ink,
                LocalTextStyle provides T.body.copy(color = p.ink),
                content = content,
            )
        }
    }
}
