package com.nothomealone.files

import android.content.Context
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * The FileProvider the camera app writes a capture through, and other apps read what the app hands them:
 * `${applicationId}.sharedfiles` in the app's manifest, with `res/xml/shared_file_paths.xml`. A class of its own, so
 * its manifest entry stands beside the profile photo's FileProvider rather than merging into it.
 */
class SharedFileProvider : FileProvider()

/**
 * Where the camera's photos and videos live until they are copied into the upload cache: the
 * app's cache folder `chat-captures/`, which the camera app writes through [SharedFileProvider], so
 * neither the camera nor the storage permission is needed. [AndroidUploadFileStore] deletes a capture once
 * it is copied.
 */
internal object CaptureFiles {
    private const val FOLDER = "chat-captures"
    private const val STAMP = "yyyyMMdd_HHmmss"

    fun authority(context: Context): String = "${context.packageName}.sharedfiles"

    /** A new, empty file named as cameras name theirs, such as `IMG_20261216_093012.jpg`; the name is what the tray shows. */
    fun newFile(
        context: Context,
        prefix: String,
        extension: String,
    ): File {
        val folder = File(context.cacheDir, FOLDER).apply { mkdirs() }
        val stamp = SimpleDateFormat(STAMP, Locale.ROOT).format(Date())
        var file = File(folder, "${prefix}_$stamp$extension")
        var number = 1
        while (!file.createNewFile()) file = File(folder, "${prefix}_${stamp}_${number++}$extension")
        return file
    }

    fun uriOf(
        context: Context,
        file: File,
    ): Uri = FileProvider.getUriForFile(context, authority(context), file)

    /** The capture file behind a FileProvider [uri] of ours, or null for any other URI. */
    fun fileOf(
        context: Context,
        uri: Uri,
    ): File? {
        if (uri.authority != authority(context)) return null
        val name = uri.lastPathSegment ?: return null
        return File(File(context.cacheDir, FOLDER), name)
    }
}
