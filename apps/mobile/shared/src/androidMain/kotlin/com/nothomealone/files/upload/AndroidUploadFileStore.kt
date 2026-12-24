package com.nothomealone.files.upload

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import io.ktor.util.cio.readChannel
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileNotFoundException
import kotlin.uuid.Uuid

/**
 * The [UploadFileStore] on Android: a picked file is read through the [ContentResolver] (its name and size
 * from [OpenableColumns], its kind from the provider) and copied into `cacheDir/chat-uploads/`, under a new
 * name keeping its extension. A camera capture, in `cacheDir/chat-captures/` behind the app's own
 * FileProvider, is deleted once copied, or once its copy fails.
 */
class AndroidUploadFileStore(
    private val context: Context,
) : UploadFileStore {
    private val resolver: ContentResolver get() = context.contentResolver

    private val directory: File get() = File(context.cacheDir, UPLOADS_FOLDER)

    override suspend fun describe(file: PickedFile): FileDescription = withContext(Dispatchers.IO) { describe(Uri.parse(file.uri)) }

    override suspend fun copyIn(file: PickedFile): CachedFile =
        withContext(Dispatchers.IO) {
            val uri = Uri.parse(file.uri)
            try {
                val description = describe(uri)
                val folder = directory.apply { mkdirs() }
                val copy = File(folder, "${Uuid.random()}${extensionOf(description)}")
                try {
                    val input = resolver.openInputStream(uri) ?: throw FileNotFoundException("No stream for $uri")
                    input.use { source -> copy.outputStream().use { source.copyTo(it) } }
                } catch (exception: Exception) {
                    copy.delete()
                    throw exception
                }
                CachedFile(copy.absolutePath, description.copy(size = copy.length()))
            } finally {
                // A capture that could not be copied is not picked again, so it goes either way.
                if (file.isCapture) deleteCapture(uri)
            }
        }

    override fun read(
        path: String,
        from: Long,
    ): ByteReadChannel {
        val file = File(path)
        if (!file.isFile) throw CachedCopyMissingException(path)
        return file.readChannel(start = from)
    }

    override suspend fun delete(path: String) {
        withContext(Dispatchers.IO) { File(path).delete() }
    }

    override suspend fun deleteAll() {
        withContext(Dispatchers.IO) {
            // Captures too, so none left behind, such as one whose camera app never answered, outlives the sign-out.
            listOf(directory, File(context.cacheDir, CAPTURES_FOLDER)).forEach { folder ->
                folder.listFiles()?.forEach { it.deleteRecursively() }
            }
        }
    }

    /** The name and size the provider gives, or the URI's last segment and an unknown size (-1). */
    private fun describe(uri: Uri): FileDescription {
        var name: String? = null
        var size: Long? = null
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameColumn = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeColumn = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (nameColumn >= 0 && !cursor.isNull(nameColumn)) name = cursor.getString(nameColumn)
                if (sizeColumn >= 0 && !cursor.isNull(sizeColumn)) size = cursor.getLong(sizeColumn)
            }
        }
        val fileName = name ?: uri.lastPathSegment ?: DEFAULT_NAME
        val mediaType =
            resolver.getType(uri)
                ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(fileName.substringAfterLast('.', "").lowercase())
                ?: DEFAULT_MEDIA_TYPE
        return FileDescription(name = fileName, mediaType = mediaType, size = size ?: UNKNOWN_SIZE)
    }

    /** The name's extension, or the one its kind usually has, with its dot; none when neither says. */
    private fun extensionOf(description: FileDescription): String {
        val extension =
            description.name.substringAfterLast('.', "").takeIf { it.isNotEmpty() && it.length <= MAX_EXTENSION }
                ?: MimeTypeMap.getSingleton().getExtensionFromMimeType(description.mediaType)
        return extension?.let { ".$it" }.orEmpty()
    }

    /** Deletes a capture of ours: through its FileProvider, or as a file when it is one in the captures folder. */
    private fun deleteCapture(uri: Uri) {
        runCatching {
            if (uri.scheme == ContentResolver.SCHEME_FILE) {
                val file = File(checkNotNull(uri.path))
                if (file.parentFile?.canonicalFile == File(context.cacheDir, CAPTURES_FOLDER).canonicalFile) file.delete()
            } else {
                resolver.delete(uri, null, null)
            }
        }
    }

    private companion object {
        const val UPLOADS_FOLDER = "chat-uploads"
        const val CAPTURES_FOLDER = "chat-captures"
        const val DEFAULT_NAME = "file"
        const val DEFAULT_MEDIA_TYPE = "application/octet-stream"
        const val UNKNOWN_SIZE = -1L

        /** Longer than this, what follows the last dot is part of the name, not an extension. */
        const val MAX_EXTENSION = 10
    }
}
