package com.vizney.sos.ui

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
                stroke = SolidColor(Color.Black), strokeLineWidth = 2f,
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
    /** 카카오 말풍선 (로그인 버튼 전용) */
    val kakao = fill("kakao", "M12,3C6.48,3 2,6.58 2,11c0,2.83 1.84,5.32 4.62,6.74L5.6,21.5c-0.09,0.33 0.28,0.6 0.57,0.41L10.62,19c0.45,0.05 0.91,0.08 1.38,0.08 5.52,0 10,-3.58 10,-8S17.52,3 12,3z")
    /** 앱 아이콘 B안 '닿는 신호' (24 칸에 맞춘 것) */
    val signal = ImageVector.Builder("signal", 24.dp, 24.dp, 108f, 108f).apply {
        addPath(PathParser().parsePathString("M50,54 A10,10 0 1,1 30,54 A10,10 0 1,1 50,54 Z").toNodes(), fill = SolidColor(Color.Black))
        for (d in listOf("M58,38 A22,22 0 0,1 58,70", "M68,26 A36,36 0 0,1 68,82")) {
            addPath(PathParser().parsePathString(d).toNodes(), stroke = SolidColor(Color.Black), strokeLineWidth = 7f, strokeLineCap = StrokeCap.Round)
        }
    }.build()
}
