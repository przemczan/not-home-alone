package com.nothomealone.files.upload

import io.ktor.util.cio.readChannel
import io.ktor.utils.io.ByteReadChannel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.net.URI
import java.net.URLConnection
import kotlin.uuid.Uuid

/**
 * The desktop JVM's file cache, for the tests: a [PickedFile]'s uri is a file's path or a `file:` URI,
 * and the copies go to [directory], each under a new name keeping its extension.
 */
class JvmUploadFileStore(
    private val directory: File,
) : UploadFileStore {
    override suspend fun describe(file: PickedFile): FileDescription =
        withContext(Dispatchers.IO) {
            val source = file.toFile()
            FileDescription(
                name = source.name,
                mediaType = URLConnection.guessContentTypeFromName(source.name) ?: DEFAULT_MEDIA_TYPE,
                size = source.length(),
            )
        }

    override suspend fun copyIn(file: PickedFile): CachedFile =
        withContext(Dispatchers.IO) {
            val source = file.toFile()
            val description = describe(file)
            directory.mkdirs()
            val extension =
                source.extension
                    .takeIf { it.isNotEmpty() }
                    ?.let { ".$it" }
                    .orEmpty()
            val copy = source.copyTo(directory.resolve("${Uuid.random()}$extension"))
            if (file.isCapture) source.delete()
            CachedFile(copy.absolutePath, description.copy(size = copy.length()))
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
        withContext(Dispatchers.IO) { directory.listFiles()?.forEach { it.deleteRecursively() } }
    }

    private fun PickedFile.toFile(): File = if (uri.startsWith("file:")) File(URI(uri)) else File(uri)

    private companion object {
        const val DEFAULT_MEDIA_TYPE = "application/octet-stream"
    }
}
