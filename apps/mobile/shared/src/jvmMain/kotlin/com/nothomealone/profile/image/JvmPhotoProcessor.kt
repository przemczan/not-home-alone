package com.nothomealone.profile.image

import androidx.compose.ui.graphics.toComposeImageBitmap
import com.nothomealone.profile.image.PhotoProcessor.Companion.AVATAR_SIDE
import com.nothomealone.profile.image.PhotoProcessor.Companion.JPEG_QUALITY
import com.nothomealone.profile.image.PhotoProcessor.Companion.PREVIEW_MAX_SIDE
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.awt.RenderingHints
import java.awt.geom.AffineTransform
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import javax.imageio.IIOImage
import javax.imageio.ImageIO
import javax.imageio.ImageWriteParam

/**
 * The [PhotoProcessor] on the desktop JVM, which only tests and screenshots use. [PickedPhoto.location] is a
 * file path, and there is no EXIF handling: the test images are upright.
 */
internal class JvmPhotoProcessor : PhotoProcessor {
    override suspend fun load(photo: PickedPhoto): LoadedPhoto =
        withContext(Dispatchers.IO) {
            val image = read(photo)
            val scale = minOf(1.0, PREVIEW_MAX_SIDE.toDouble() / maxOf(image.width, image.height))
            val preview =
                if (scale < 1.0) {
                    resized(image, (image.width * scale).toInt().coerceAtLeast(1), (image.height * scale).toInt().coerceAtLeast(1))
                } else {
                    image
                }
            LoadedPhoto(photo, preview.toComposeImageBitmap(), image.width, image.height)
        }

    override suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray =
        withContext(Dispatchers.IO) {
            val turned = turnedLeft(read(photo), quarterTurns)
            val left = crop.left.coerceIn(0, turned.width - 1)
            val top = crop.top.coerceIn(0, turned.height - 1)
            val side = crop.size.coerceIn(1, minOf(turned.width - left, turned.height - top))
            val avatar = resized(turned.getSubimage(left, top, side, side), AVATAR_SIDE, AVATAR_SIDE)
            encodeJpeg(avatar)
        }

    override fun discard(photo: PickedPhoto) {
        if (photo.isCapture) File(photo.location).delete()
    }

    private fun read(photo: PickedPhoto): BufferedImage =
        try {
            ImageIO.read(File(photo.location)) ?: throw PhotoUnreadableException()
        } catch (failure: IOException) {
            throw PhotoUnreadableException(failure)
        }

    private fun resized(
        source: BufferedImage,
        width: Int,
        height: Int,
    ): BufferedImage {
        val result = BufferedImage(width, height, BufferedImage.TYPE_INT_RGB)
        val graphics = result.createGraphics()
        graphics.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR)
        graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY)
        graphics.drawImage(source, 0, 0, width, height, null)
        graphics.dispose()
        return result
    }

    /** [source] turned [quarterTurns] quarter turns counter-clockwise. */
    private fun turnedLeft(
        source: BufferedImage,
        quarterTurns: Int,
    ): BufferedImage {
        val turns = ((quarterTurns % 4) + 4) % 4
        if (turns == 0) return source
        val swapped = turns % 2 == 1
        val result =
            BufferedImage(
                if (swapped) source.height else source.width,
                if (swapped) source.width else source.height,
                BufferedImage.TYPE_INT_RGB,
            )
        // AWT's positive angles turn clockwise, so a left turn is negative; the translation keeps it in bounds.
        val transform = AffineTransform()
        transform.translate(result.width / 2.0, result.height / 2.0)
        transform.rotate(Math.toRadians(-90.0 * turns))
        transform.translate(-source.width / 2.0, -source.height / 2.0)
        val graphics = result.createGraphics()
        graphics.drawImage(source, transform, null)
        graphics.dispose()
        return result
    }

    private fun encodeJpeg(image: BufferedImage): ByteArray {
        val writer = ImageIO.getImageWritersByFormatName("jpeg").next()
        val parameters =
            writer.defaultWriteParam.apply {
                compressionMode = ImageWriteParam.MODE_EXPLICIT
                compressionQuality = JPEG_QUALITY / 100f
            }
        val output = ByteArrayOutputStream()
        ImageIO.createImageOutputStream(output).use { stream ->
            writer.output = stream
            writer.write(null, IIOImage(image, null, null), parameters)
        }
        writer.dispose()
        return output.toByteArray()
    }
}
