package com.nothomealone.profile.image

import android.content.Context
import android.net.Uri
import java.io.File

/**
 * Where camera captures live. They stay in the app's cache folder, which the camera app writes through a
 * FileProvider, so neither the camera nor the storage permission is needed.
 */
internal object ProfilePhotoFiles {
    private const val FOLDER = "profile-photos"

    fun authority(context: Context): String = "${context.packageName}.profilephotos"

    fun newCaptureFile(context: Context): File {
        val folder = File(context.cacheDir, FOLDER).apply { mkdirs() }
        return File.createTempFile("capture", ".jpg", folder)
    }

    /** The capture file behind a FileProvider [uri] of ours, or null for any other URI. */
    fun captureFileOf(
        context: Context,
        uri: Uri,
    ): File? {
        if (uri.authority != authority(context)) return null
        val name = uri.lastPathSegment ?: return null
        return File(File(context.cacheDir, FOLDER), name)
    }
}
