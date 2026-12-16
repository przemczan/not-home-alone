package com.nothomealone.profile.image

import androidx.compose.ui.graphics.ImageBitmap
import com.nothomealone.ui.components.CropRect
import org.koin.core.module.Module

/**
 * A photo the member took or picked (design 4.2), by where the platform reads it: a content URI on Android.
 * [isCapture] marks a camera capture the app wrote itself, which [PhotoProcessor.discard] deletes.
 */
data class PickedPhoto(
    val location: String,
    val isCapture: Boolean,
)

/** A photo ready to crop: an upright [preview] small enough to show, and the full photo's upright size. */
class LoadedPhoto(
    val photo: PickedPhoto,
    val preview: ImageBitmap,
    val width: Int,
    val height: Int,
)

/** Turns a picked photo into the avatar the server takes (design 4.3), off the main thread. */
interface PhotoProcessor {
    /**
     * Reads [photo] turned upright by its EXIF orientation, with a preview of at most [PREVIEW_MAX_SIDE]
     * pixels a side; fails with [PhotoUnreadableException] for a file that isn't an image it can decode.
     */
    suspend fun load(photo: PickedPhoto): LoadedPhoto

    /**
     * The square [crop] of the upright photo turned [quarterTurns] a quarter turn left each, in full-size
     * pixels of the turned photo, as a [AVATAR_SIDE]×[AVATAR_SIDE] JPEG of quality [JPEG_QUALITY].
     */
    suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray

    /** Deletes a camera capture once it is no longer needed; a picked photo is the member's and stays. */
    fun discard(photo: PickedPhoto)

    companion object {
        const val PREVIEW_MAX_SIDE: Int = 2048
        const val AVATAR_SIDE: Int = 512
        const val JPEG_QUALITY: Int = 85
    }
}

class PhotoUnreadableException(
    cause: Throwable? = null,
) : Exception("The photo can't be read", cause)

/** The platform's [PhotoProcessor]. */
internal expect val profileImageModule: Module
