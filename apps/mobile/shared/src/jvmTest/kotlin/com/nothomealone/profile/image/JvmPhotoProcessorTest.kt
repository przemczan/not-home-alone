package com.nothomealone.profile.image

import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.test.runTest
import java.awt.Color
import java.awt.image.BufferedImage
import java.io.File
import javax.imageio.ImageIO
import kotlin.io.path.createTempDirectory
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class JvmPhotoProcessorTest {
    private val processor = JvmPhotoProcessor()
    private val folder = createTempDirectory("photo-processor").toFile()

    // 400x300: red top-left, green top-right, blue bottom-left, yellow bottom-right.
    private fun quadrantPhoto(): PickedPhoto {
        val image = BufferedImage(400, 300, BufferedImage.TYPE_INT_RGB)
        for (x in 0 until 400) {
            for (y in 0 until 300) {
                val color =
                    when {
                        x < 200 && y < 150 -> Color.RED
                        x >= 200 && y < 150 -> Color.GREEN
                        x < 200 -> Color.BLUE
                        else -> Color.YELLOW
                    }
                image.setRGB(x, y, color.rgb)
            }
        }
        val file = File(folder, "quadrants.png")
        ImageIO.write(image, "png", file)
        return PickedPhoto(file.path, isCapture = false)
    }

    private fun assertClose(
        expected: Color,
        actual: Int,
    ) {
        val color = Color(actual)
        assertTrue(
            abs(expected.red - color.red) < 40 && abs(expected.green - color.green) < 40 && abs(expected.blue - color.blue) < 40,
            "Expected $expected but was $color",
        )
    }

    @Test
    fun loadsTheFullSizeDimensions() =
        runTest {
            val loaded = processor.load(quadrantPhoto())
            assertEquals(400, loaded.width)
            assertEquals(300, loaded.height)
        }

    @Test
    fun cropsToA512SquareJpeg() =
        runTest {
            val bytes = processor.cropToAvatar(quadrantPhoto(), CropRect(0, 0, 300), 0)
            val avatar = ImageIO.read(bytes.inputStream())
            assertEquals(512, avatar.width)
            assertEquals(512, avatar.height)
            // JPEG files start with the SOI marker.
            assertEquals(0xFF.toByte(), bytes[0])
            assertEquals(0xD8.toByte(), bytes[1])
        }

    @Test
    fun aQuarterTurnLeftBringsTheTopRightQuadrantToTheTopLeft() =
        runTest {
            // Turned left, the 300x400 photo has green top-left, yellow top-right, red bottom-left.
            val bytes = processor.cropToAvatar(quadrantPhoto(), CropRect(0, 0, 100), 1)
            assertClose(Color.GREEN, ImageIO.read(bytes.inputStream()).getRGB(256, 256))
            val bottom = processor.cropToAvatar(quadrantPhoto(), CropRect(0, 300, 100), 1)
            assertClose(Color.RED, ImageIO.read(bottom.inputStream()).getRGB(256, 256))
            val right = processor.cropToAvatar(quadrantPhoto(), CropRect(200, 0, 100), 1)
            assertClose(Color.YELLOW, ImageIO.read(right.inputStream()).getRGB(256, 256))
        }

    @Test
    fun anUnreadableFileFailsToLoad() =
        runTest {
            val file = File(folder, "not-an-image.txt").apply { writeText("hello") }
            assertFailsWith<PhotoUnreadableException> { processor.load(PickedPhoto(file.path, isCapture = false)) }
        }

    @Test
    fun discardingACaptureDeletesItButAPickedPhotoStays() {
        val capture = File(folder, "capture.jpg").apply { writeText("x") }
        val picked = File(folder, "picked.jpg").apply { writeText("x") }
        processor.discard(PickedPhoto(capture.path, isCapture = true))
        processor.discard(PickedPhoto(picked.path, isCapture = false))
        assertTrue(!capture.exists())
        assertTrue(picked.exists())
    }
}
