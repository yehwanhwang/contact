package com.vizney.contact.ui

import androidx.compose.ui.graphics.Color
import com.vizney.contact.ui.theme.DarkPalette
import com.vizney.contact.ui.theme.LightPalette
import com.vizney.contact.ui.theme.Palette
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.math.pow

/** WCAG 2.1 AA: 글자 4.5:1, 입력 칸 둘레·사람 색 막대 같은 그림 3:1 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], application = android.app.Application::class)
class DesignTokensTest {
    private fun lum(c: Color): Double {
        fun ch(v: Float): Double = if (v <= 0.03928f) v / 12.92 else ((v + 0.055) / 1.055).pow(2.4)
        return 0.2126 * ch(c.red) + 0.7152 * ch(c.green) + 0.0722 * ch(c.blue)
    }

    private fun ratio(a: Color, b: Color): Double {
        val (x, y) = lum(a) to lum(b)
        return (maxOf(x, y) + 0.05) / (minOf(x, y) + 0.05)
    }

    private fun check(name: String, fg: Color, bg: Color, min: Double) {
        val r = ratio(fg, bg)
        assertTrue("$name: ${"%.2f".format(r)}:1 < $min:1", r >= min)
    }

    private fun palette(tag: String, p: Palette) {
        for ((bgName, bg) in listOf("bg" to p.bg, "soft" to p.soft)) {
            check("$tag ink/$bgName", p.ink, bg, 4.5)
            check("$tag muted/$bgName", p.muted, bg, 4.5)
            check("$tag red/$bgName", p.red, bg, 4.5)
        }
        check("$tag onInk/ink", p.onInk, p.ink, 4.5)
        check("$tag onInk/red (배지)", p.onInk, p.red, 4.5)
        // 입력 칸 둘레와 칩 테두리는 ink 1.5dp
        check("$tag 둘레 ink/bg", p.ink, p.bg, 3.0)
        p.tones.forEachIndexed { i, t -> check("$tag 사람 색 t${i + 1}/bg", t, p.bg, 3.0) }
    }

    @Test fun lightPaletteMeetsAA() = palette("밝은", LightPalette)

    @Test fun darkPaletteMeetsAA() = palette("어두운", DarkPalette)
}
