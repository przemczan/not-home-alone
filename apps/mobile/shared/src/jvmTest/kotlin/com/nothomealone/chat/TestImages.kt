package com.nothomealone.chat

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asSkiaBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import coil3.ImageLoader
import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import coil3.asImage
import coil3.decode.DataSource
import coil3.intercept.Interceptor
import coil3.request.SuccessResult

/**
 * Coil for the tests, as no server answers them: an image under [ChatStates.FILES] is a made-up photo,
 * the same for a file's thumbnail and display copy, and any other request goes on as Coil's own would.
 * [install] makes it the app's image loader, as App.kt does with the real one, its photos [install]'s scale times
 * their size, for a picture of a screen with more pixels to a dp.
 */
object TestImages {
    // Replacing the app's loader is what a test may do and the app mustn't.
    @OptIn(DelicateCoilApi::class)
    fun install(scale: Int = 1) {
        SingletonImageLoader.setUnsafe { context -> ImageLoader.Builder(context).components { add(fixtureFiles(scale)) }.build() }
    }

    private fun fixtureFiles(scale: Int) =
        Interceptor { chain ->
            val url = chain.request.data as? String
            if (url == null || !url.startsWith(ChatStates.FILES)) return@Interceptor chain.proceed()
            val fileId = url.removePrefix("${ChatStates.FILES}/").substringBefore('/')
            SuccessResult(image = photoOf(fileId, scale).asSkiaBitmap().asImage(), request = chain.request, dataSource = DataSource.MEMORY)
        }

    /** One of a few landscapes by the file's id, each 400 × 300, a thumbnail's size, times [scale]. */
    private fun photoOf(
        fileId: String,
        scale: Int,
    ): ImageBitmap {
        val scene = scenes[fileId.hashCode().mod(scenes.size)]
        val bitmap = ImageBitmap(WIDTH * scale, HEIGHT * scale)
        val canvas = Canvas(bitmap).apply { scale(scale.toFloat(), scale.toFloat()) }
        CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, canvas, Size(WIDTH.toFloat(), HEIGHT.toFloat())) {
            drawRect(Brush.verticalGradient(scene.sky, endY = HEIGHT * HORIZON))
            drawCircle(scene.sun, radius = 34f, center = Offset(scene.sunX * WIDTH, 80f))
            drawRect(scene.ground, topLeft = Offset(0f, HEIGHT * HORIZON), size = Size(WIDTH.toFloat(), HEIGHT * (1 - HORIZON)))
            drawOval(scene.hill, topLeft = Offset(-80f, HEIGHT * 0.72f), size = Size(WIDTH * 0.9f, 160f))
        }
        return bitmap
    }

    private class Scene(
        val sky: List<Color>,
        val sun: Color,
        val sunX: Float,
        val ground: Color,
        val hill: Color,
    )

    // The design's own made-up photos (`.attach-img`): a summer meadow and a dusk over the lake, and a beach.
    private val scenes =
        listOf(
            Scene(listOf(Color(0xFF9EC5E8), Color(0xFFCFE3F2)), Color(0xFFFFD98A), 0.75f, Color(0xFF7FAE6E), Color(0xFF4C7D44)),
            Scene(listOf(Color(0xFFF3C7A5), Color(0xFFE89B7A)), Color(0xFFFFF1C9), 0.25f, Color(0xFF6D5A7D), Color(0xFF2F2840)),
            Scene(listOf(Color(0xFF7DB9E8), Color(0xFFE0F0FA)), Color(0xFFFFE9A8), 0.55f, Color(0xFFE8D3A2), Color(0xFF3B82B6)),
        )

    private const val WIDTH = 400
    private const val HEIGHT = 300
    private const val HORIZON = 0.56f
}
