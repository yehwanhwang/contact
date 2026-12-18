package com.vizney.contact.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

/** 24×24 아이콘. 색은 Icon 의 tint 로 정한다. */
object Ic {
    private fun line(name: String, vararg paths: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) {
            b.addPath(
                pathData = PathParser().parsePathString(d).toNodes(),
                stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f,
                strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round,
            )
        }
        return b.build()
    }

    private fun fill(name: String, vararg paths: String): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) b.addPath(pathData = PathParser().parsePathString(d).toNodes(), fill = SolidColor(Color.Black))
        return b.build()
    }

    val back = line("back", "M15,5 L8,12 L15,19")
    val chevron = line("chevron", "M9,5 L16,12 L9,19")
    val phone = line("phone", "M22,16.92v3a2,2 0 0,1 -2.18,2 19.79,19.79 0 0,1 -8.63,-3.07 19.5,19.5 0 0,1 -6,-6 19.79,19.79 0 0,1 -3.07,-8.67A2,2 0 0,1 4.11,2h3a2,2 0 0,1 2,1.72c0.13,0.96 0.36,1.9 0.7,2.81a2,2 0 0,1 -0.45,2.11L8.09,9.91a16,16 0 0,0 6,6l1.27,-1.27a2,2 0 0,1 2.11,-0.45c0.91,0.34 1.85,0.57 2.81,0.7A2,2 0 0,1 22,16.92z")
    val check = line("check", "M5,12.5 L10,17.5 L19,7")
    val plus = line("plus", "M12,5 L12,19", "M5,12 L19,12")
    val close = line("close", "M6,6 L18,18", "M18,6 L6,18")
    val share = line("share", "M12,3 L12,15", "M7,8 L12,3 L17,8", "M5,13 L5,20 L19,20 L19,13")
    val settings = line("settings", "M12,15a3,3 0 1,0 0,-6a3,3 0 1,0 0,6z", "M19.4,15a1.65,1.65 0 0,0 0.33,1.82l0.06,0.06a2,2 0 1,1 -2.83,2.83l-0.06,-0.06a1.65,1.65 0 0,0 -1.82,-0.33 1.65,1.65 0 0,0 -1,1.51V21a2,2 0 0,1 -4,0v-0.09A1.65,1.65 0 0,0 9,19.4a1.65,1.65 0 0,0 -1.82,0.33l-0.06,0.06a2,2 0 1,1 -2.83,-2.83l0.06,-0.06A1.65,1.65 0 0,0 4.68,15a1.65,1.65 0 0,0 -1.51,-1H3a2,2 0 0,1 0,-4h0.09A1.65,1.65 0 0,0 4.6,9a1.65,1.65 0 0,0 -0.33,-1.82l-0.06,-0.06a2,2 0 1,1 2.83,-2.83l0.06,0.06A1.65,1.65 0 0,0 9,4.68a1.65,1.65 0 0,0 1,-1.51V3a2,2 0 0,1 4,0v0.09a1.65,1.65 0 0,0 1,1.51 1.65,1.65 0 0,0 1.82,-0.33l0.06,-0.06a2,2 0 1,1 2.83,2.83l-0.06,0.06A1.65,1.65 0 0,0 19.4,9a1.65,1.65 0 0,0 1.51,1H21a2,2 0 0,1 0,4h-0.09a1.65,1.65 0 0,0 -1.51,1z")
    // 아래 탭
    val people = line("people", "M12,12a4,4 0 1,0 0,-8a4,4 0 1,0 0,8z", "M4,20c0,-4 3.6,-6 8,-6s8,2 8,6")
    val tidy = line("tidy", "M4,6 L20,6", "M4,12 L14,12", "M4,18 L10,18", "M14,17.5 L16.5,20 L21,15")
    val stats = line("stats", "M5,20 L5,13", "M12,20 L12,5", "M19,20 L19,10")
    val sos = line("sos", "M12,3 L19,6 L19,11c0,4.5 -3,8 -7,10c-4,-2 -7,-5.5 -7,-10 L5,6z", "M12,8 L12,12.5", "M12,15.5 L12,15.6")
    /** 카카오 말풍선 (로그인 버튼 전용) */
    val kakao = fill("kakao", "M12,3C6.48,3 2,6.58 2,11c0,2.83 1.84,5.32 4.62,6.74L5.6,21.5c-0.09,0.33 0.28,0.6 0.57,0.41L10.62,19c0.45,0.05 0.91,0.08 1.38,0.08 5.52,0 10,-3.58 10,-8S17.52,3 12,3z")
}
