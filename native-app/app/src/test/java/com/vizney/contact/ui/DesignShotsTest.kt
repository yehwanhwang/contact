package com.vizney.contact.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.github.takahirom.roborazzi.captureRoboImage
import com.vizney.contact.ui.theme.LocalPalette
import com.vizney.contact.ui.theme.ContactTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * 디자인 보기의 부분마다 화면을 찍어 build/shots/ 에 남긴다(Actions 가 ci-logs-native 브랜치에 올린다).
 * 찍는 김에 누를 수 있는 것이 모두 48dp 이상인지 잰다.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [36], application = android.app.Application::class, qualifiers = "w400dp-h4000dp-xhdpi")
class DesignShotsTest {
    @get:Rule val rule = createComposeRule()

    private data class Look(val part: GalleryPart, val dark: Boolean, val fontScale: Float, val width: Int)

    private var look by mutableStateOf<Look?>(null)

    private fun start() {
        rule.setContent {
            val l = look ?: return@setContent
            ContactTheme(dark = l.dark) {
                val d = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(d.density, l.fontScale)) {
                    Box(Modifier.testTag("shot").width(l.width.dp).background(LocalPalette.current.bg)) { l.part.content() }
                }
            }
        }
    }

    private fun shoot(l: Look) {
        look = l
        rule.waitForIdle()
        val name = "${l.part.name}-${if (l.dark) "dark" else "light"}" + (if (l.fontScale != 1f) "-font${(l.fontScale * 100).toInt()}" else "") + (if (l.width != 400) "-w${l.width}" else "")
        rule.onNodeWithTag("shot").captureRoboImage("build/shots/$name.png")
        checkTouchTargets(name)
    }

    private fun checkTouchTargets(name: String) {
        val nodes = rule.onNodeWithTag("shot").fetchSemanticsNode().let { root ->
            buildList { fun walk(n: androidx.compose.ui.semantics.SemanticsNode) { add(n); n.children.forEach(::walk) }; walk(root) }
        }
        val density = nodes.first().layoutInfo.density.density
        for (n in nodes) {
            if (!n.config.contains(SemanticsActions.OnClick)) continue
            val w = n.size.width / density
            val h = n.size.height / density
            assertTrue("$name: 누름 영역이 48dp 보다 작다 (${w.toInt()}×${h.toInt()}dp) ${n.config}", w >= 47.5f && h >= 47.5f)
        }
    }

    @Test fun everyPartLightAndDark() {
        start()
        for (part in GalleryParts) for (dark in listOf(false, true)) shoot(Look(part, dark, 1f, 400))
    }

    @Test fun bigText() {
        start()
        val parts = GalleryParts.filter { it.name in setOf("rows", "buttons", "example-home", "example-person", "app-tabs", "people-list", "people-detail", "note-new") }
        for (part in parts) {
            shoot(Look(part, false, 1.5f, 400))
            shoot(Look(part, false, 2f, 360))
        }
    }
}
