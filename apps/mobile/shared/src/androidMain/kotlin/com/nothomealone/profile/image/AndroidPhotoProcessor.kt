package com.nothomealone.profile.image

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import androidx.compose.ui.graphics.asImageBitmap
import androidx.exifinterface.media.ExifInterface
import com.nothomealone.profile.image.PhotoProcessor.Companion.AVATAR_SIDE
import com.nothomealone.profile.image.PhotoProcessor.Companion.JPEG_QUALITY
import com.nothomealone.profile.image.PhotoProcessor.Companion.PREVIEW_MAX_SIDE
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.IOException

/**
 * The [PhotoProcessor] on Android. It decodes sampled bitmaps so a 50-megapixel photo never sits whole in
 * memory, and applies the EXIF orientation itself because [BitmapFactory] ignores it.
 */
class AndroidPhotoProcessor(
    private val context: Context,
) : PhotoProcessor {
    override suspend fun load(photo: PickedPhoto): LoadedPhoto =
        withContext(Dispatchers.IO) {
            try {
                val uri = Uri.parse(photo.location)
                val (rawWidth, rawHeight) = readBounds(uri)
                val orientation = readOrientation(uri)
                val sample = sampleSizeFor(maxOf(rawWidth, rawHeight), PREVIEW_MAX_SIDE)
                val decoded = decode(uri, sample)
                val upright = transform(decoded, orientationMatrix(orientation))
                val swapped = swapsSides(orientation)
                LoadedPhoto(
                    photo = photo,
                    preview = upright.asImageBitmap(),
                    width = if (swapped) rawHeight else rawWidth,
                    height = if (swapped) rawWidth else rawHeight,
                )
            } catch (failure: IOException) {
                throw PhotoUnreadableException(failure)
            } catch (failure: SecurityException) {
                throw PhotoUnreadableException(failure)
            } catch (failure: RuntimeException) {
                throw PhotoUnreadableException(failure)
            } catch (failure: OutOfMemoryError) {
                throw PhotoUnreadableException(failure)
            }
        }

    override suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray =
        withContext(Dispatchers.IO) {
            try {
                val uri = Uri.parse(photo.location)
                val orientation = readOrientation(uri)
                // The largest sampling that still leaves the square at least AVATAR_SIDE pixels wide.
                var sample = 1
                while (crop.size / (sample * 2) >= AVATAR_SIDE) sample *= 2
                val decoded = decode(uri, sample)
                val matrix =
                    orientationMatrix(orientation).apply {
                        // Android turns clockwise for positive angles; the crop's turns are to the left.
                        postRotate(-90f * quarterTurns)
                    }
                val turned = transform(decoded, matrix)
                val left = (crop.left / sample).coerceIn(0, turned.width - 1)
                val top = (crop.top / sample).coerceIn(0, turned.height - 1)
                val side = (crop.size / sample).coerceIn(1, minOf(turned.width - left, turned.height - top))
                val square = Bitmap.createBitmap(turned, left, top, side, side)
                if (square !== turned) turned.recycle()
                val avatar = Bitmap.createScaledBitmap(square, AVATAR_SIDE, AVATAR_SIDE, true)
                if (avatar !== square) square.recycle()
                val output = ByteArrayOutputStream()
                val written = avatar.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, output)
                avatar.recycle()
                if (!written) throw IOException("The avatar couldn't be encoded")
                output.toByteArray()
            } catch (failure: IOException) {
                throw PhotoUnreadableException(failure)
            } catch (failure: SecurityException) {
                throw PhotoUnreadableException(failure)
            } catch (failure: OutOfMemoryError) {
                throw PhotoUnreadableException(failure)
            }
        }

    override fun discard(photo: PickedPhoto) {
        if (!photo.isCapture) return
        ProfilePhotoFiles.captureFileOf(context, Uri.parse(photo.location))?.delete()
    }

    private fun readBounds(uri: Uri): Pair<Int, Int> {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        openStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
        if (options.outWidth <= 0 || options.outHeight <= 0) throw IOException("Not an image")
        return options.outWidth to options.outHeight
    }

    private fun decode(
        uri: Uri,
        sample: Int,
    ): Bitmap {
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return openStream(uri).use { BitmapFactory.decodeStream(it, null, options) } ?: throw IOException("Not an image")
    }

    private fun readOrientation(uri: Uri): Int =
        try {
            openStream(uri).use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            }
        } catch (_: IOException) {
            // A photo without readable metadata is taken as upright.
            ExifInterface.ORIENTATION_NORMAL
        }

    private fun openStream(uri: Uri) = context.contentResolver.openInputStream(uri) ?: throw IOException("No stream for $uri")

    private fun sampleSizeFor(
        longerSide: Int,
        limit: Int,
    ): Int {
        var sample = 1
        while (longerSide / sample > limit) sample *= 2
        return sample
    }

    private fun swapsSides(orientation: Int): Boolean =
        orientation in
            setOf(
                ExifInterface.ORIENTATION_TRANSPOSE,
                ExifInterface.ORIENTATION_ROTATE_90,
                ExifInterface.ORIENTATION_TRANSVERSE,
                ExifInterface.ORIENTATION_ROTATE_270,
            )

    private fun orientationMatrix(orientation: Int): Matrix =
        Matrix().apply {
            when (orientation) {
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> {
                    postScale(-1f, 1f)
                }

                ExifInterface.ORIENTATION_ROTATE_180 -> {
                    postRotate(180f)
                }

                ExifInterface.ORIENTATION_FLIP_VERTICAL -> {
                    postScale(1f, -1f)
                }

                ExifInterface.ORIENTATION_TRANSPOSE -> {
                    postRotate(90f)
                    postScale(-1f, 1f)
                }

                ExifInterface.ORIENTATION_ROTATE_90 -> {
                    postRotate(90f)
                }

                ExifInterface.ORIENTATION_TRANSVERSE -> {
                    postRotate(-90f)
                    postScale(-1f, 1f)
                }

                ExifInterface.ORIENTATION_ROTATE_270 -> {
                    postRotate(270f)
                }
            }
        }

    /** [source] through [matrix], recycled when a new bitmap came out of it. */
    private fun transform(
        source: Bitmap,
        matrix: Matrix,
    ): Bitmap {
        if (matrix.isIdentity) return source
        val result = Bitmap.createBitmap(source, 0, 0, source.width, source.height, matrix, true)
        if (result !== source) source.recycle()
        return result
    }
}
