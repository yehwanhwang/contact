package com.vizney.contact.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.vizney.contact.R

/*
 * 비상연락망 디자인 시스템 — 값(토큰)
 *
 * 기준은 '흑백 에디토리얼 스타일 가이드'(부부 캘린더 native-app 의 Theme.kt·Components.kt)이고,
 * 비상연락망이 지켜 온 규칙을 그 위에 얹는다.
 *  - 밝기는 폰 설정을 따른다(isSystemInDarkTheme). 앱 안에 밝기 스위치는 없다.
 *  - 글자는 모두 sp 라 폰의 글자 크기를 따른다. 본문은 17sp(어르신 기준, 캘린더는 15sp).
 *  - 글자와 그 바탕은 4.5:1 이상, 입력 칸 둘레·사람 색 막대는 3:1 이상(DesignTokensTest 가 잰다).
 *  - 누름 영역은 48dp 이상(안드로이드 권장), 할 일 버튼은 54dp.
 *  - 색은 작은 표시에만: 사람 색 막대, 지우기·나가기 빨강, 카카오 버튼 노랑. 버튼과 강조는 먹색 면으로.
 *  - 그림자·카드·회색 바탕 화면을 쓰지 않는다. 묶음은 섹션 라벨과 1px 선으로 나눈다.
 */

@Immutable
data class Palette(
    /** 모든 바탕(화면·창·목록 줄) */
    val bg: Color,
    /** 글자, 채운 버튼, 굵은 선, 입력 칸 둘레 */
    val ink: Color,
    /** 보조 글자(소속, 설명). bg·soft 와 4.5:1 이상 */
    val muted: Color,
    /** 빈 칸 안내 글자처럼 읽지 않아도 되는 것만. 글자로 쓰지 않는다 */
    val faint: Color,
    /** 줄 사이 1px 선, 창 손잡이 */
    val line: Color,
    /** 지금 볼 것 블록, 눌린 줄, 꺼진 버튼 바탕 */
    val soft: Color,
    /** 지우기·나가기 글자, 잘못 적은 칸. bg·soft 와 4.5:1 이상 */
    val red: Color,
    /** 알림 점(글자 아님) */
    val dot: Color,
    /** 먹색 면 위 글자 */
    val onInk: Color,
    /** 사람 색 막대(t1~t6). 글자로 쓰지 않는다. bg 와 3:1 이상 */
    val tones: List<Color>,
    val dark: Boolean,
)

val LightPalette = Palette(
    bg = Color(0xFFFFFFFF), ink = Color(0xFF111111), muted = Color(0xFF6B6B6B), faint = Color(0xFFB8B8B8),
    line = Color(0xFFECECEC), soft = Color(0xFFF2F2F2), red = Color(0xFFC42420), dot = Color(0xFFE5484D),
    onInk = Color(0xFFFFFFFF),
    // blue, green, pink, purple, teal, brown (웹 model.js 의 toneOf 차례 t1~t6)
    tones = listOf(0xFF2F6FEB, 0xFF1F9D55, 0xFFE6497A, 0xFF8B5CF6, 0xFF0E9FB5, 0xFF9A7B56).map(::Color),
    dark = false,
)
val DarkPalette = Palette(
    bg = Color(0xFF0B0B0B), ink = Color(0xFFF5F5F5), muted = Color(0xFFA3A3A3), faint = Color(0xFF555555),
    line = Color(0xFF242424), soft = Color(0xFF1C1C1C), red = Color(0xFFFF6369), dot = Color(0xFFFF6369),
    onInk = Color(0xFF0B0B0B),
    tones = listOf(0xFF5B8DEF, 0xFF2FBF71, 0xFFF472A0, 0xFFA78BFA, 0xFF2EC4D6, 0xFFB89670).map(::Color),
    dark = true,
)

/** 카카오가 정한 로그인 버튼 색 (밝기와 상관없이 같다). 앱에서 노랑은 여기에만 쓴다 */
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

/** 숫자(전화번호, 날짜, 개수)용 */
@OptIn(ExperimentalTextApi::class)
val InterTight = FontFamily(
    listOf(500, 600, 700, 800).map { w ->
        Font(R.font.inter_tight, FontWeight(w), variationSettings = FontVariation.Settings(FontVariation.weight(w)))
    },
)

/** 글자. 크기는 sp 라 폰 글자 크기만큼 커진다. 줄 높이는 em 이라 글자와 함께 커진다 */
object T {
    /**
     * 한글은 낱말(띄어쓰기) 단위로 줄을 바꾼다: '누르세/요', '들어오려고/해' 처럼 한 낱말이 쪼개지지 않게.
     * 안드로이드 13(API 33) 이상에서 된다. 그 아래에서는 예전처럼 글자 단위로 바뀐다.
     */
    private val koreanLines = LineBreak(LineBreak.Strategy.Balanced, LineBreak.Strictness.Normal, LineBreak.WordBreak.Phrase)
    private val korean = LocaleList("ko-KR")

    fun sans(size: TextUnit, weight: FontWeight = FontWeight.Normal, spacing: TextUnit = 0.sp, lineHeight: TextUnit = 1.4.em) =
        TextStyle(
            fontFamily = Pretendard, fontSize = size, fontWeight = weight, letterSpacing = spacing, lineHeight = lineHeight,
            lineBreak = koreanLines, localeList = korean,
        )

    /** 숫자 자리가 흔들리지 않게 tabular-nums */
    fun num(size: TextUnit, weight: FontWeight = FontWeight.SemiBold, spacing: TextUnit = 0.sp) =
        TextStyle(fontFamily = InterTight, fontSize = size, fontWeight = weight, letterSpacing = spacing, fontFeatureSettings = "tnum", lineHeight = 1.3.em)

    /** 한 사람 화면의 큰 이름 */
    val display = sans(32.sp, FontWeight.ExtraBold, (-0.02).em, 1.2.em)
    /** 화면 제목 */
    val title = sans(30.sp, FontWeight.ExtraBold, (-0.02).em, 1.2.em)
    /** 머리줄·창 제목 */
    val header = sans(19.sp, FontWeight.Bold)
    /** 본문 (웹과 같은 17) */
    val body = sans(17.sp, lineHeight = 1.45.em)
    val bodyBold = sans(17.sp, FontWeight.Bold, lineHeight = 1.45.em)
    /** 줄 제목(사람 이름) */
    val rowTitle = sans(17.sp, FontWeight.Bold)
    /** 큰 버튼 */
    val button = sans(18.sp, FontWeight.Bold, lineHeight = 1.3.em)
    /** 알약 버튼·칩·입력 칸 이름 */
    val label = sans(15.sp, FontWeight.Bold, lineHeight = 1.3.em)
    /** 섹션 라벨 */
    val section = sans(14.sp, FontWeight.Bold, 0.04.em)
    /** 덧붙이는 글(소속, 설명, 시각) — 색은 muted */
    val small = sans(14.sp)
    val sub = sans(15.sp)
    /** 전화번호(줄 안) */
    val phone = num(16.sp, FontWeight.Medium)
    /** 전화번호 크게(한 사람 화면) */
    val phoneBig = num(28.sp, FontWeight.Bold, (-0.02).em)
}

/** 여백 (dp). 글자가 커져도 여백은 그대로 두고 높이만 늘어난다 */
object Space {
    /** 목록 화면 좌우 */
    val screen = 20.dp
    /** 상세·입력 화면 좌우 */
    val form = 24.dp
    val rowY = 12.dp
    val rowGap = 14.dp
    val sectionTop = 24.dp
    val sectionBottom = 6.dp
    val block = 14.dp
    val buttonGap = 10.dp
}

/** 크기 (dp) */
object Size {
    /** 누름 영역 최소 (안드로이드 권장 48dp, WCAG 2.5.8 보다 크다) */
    val touch = 48.dp
    /** 할 일 버튼 */
    val bigButton = 54.dp
    val row = 64.dp
    val nameMark = 40.dp
    val nameMarkLarge = 64.dp
    val bar = 4.dp
}

/** 모양 */
object Shapes {
    val pill = RoundedCornerShape(999.dp)
    val button = RoundedCornerShape(16.dp)
    val block = RoundedCornerShape(16.dp)
    val field = RoundedCornerShape(14.dp)
    val toast = RoundedCornerShape(14.dp)
    val sheet = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp)
    val bar = RoundedCornerShape(2.dp)
}

/**
 * 움직임 (ms). Compose 애니메이션은 폰의 '애니메이션 삭제'(개발자·접근성 설정의 애니메이션 배율 0)를 따라
 * 저절로 꺼진다. 그래서 따로 스위치를 두지 않는다.
 */
object Motion {
    const val screen = 260
    const val fade = 200
    const val sheet = 240
    const val press = 120
}

@Composable
fun ContactTheme(dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val p = if (dark) DarkPalette else LightPalette
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = p.ink, onPrimary = p.onInk, background = p.bg, onBackground = p.ink,
        surface = p.bg, onSurface = p.ink, surfaceVariant = p.soft, onSurfaceVariant = p.muted,
        secondary = p.ink, onSecondary = p.onInk, error = p.red, onError = p.onInk, outline = p.ink, outlineVariant = p.line,
        surfaceContainer = p.bg, surfaceContainerHigh = p.bg, surfaceContainerHighest = p.soft, surfaceContainerLow = p.bg,
        surfaceContainerLowest = p.bg, surfaceTint = p.bg, scrim = Color.Black,
        primaryContainer = p.soft, onPrimaryContainer = p.ink, secondaryContainer = p.soft, onSecondaryContainer = p.ink,
        tertiary = p.ink, inverseSurface = p.ink, inverseOnSurface = p.onInk,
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
