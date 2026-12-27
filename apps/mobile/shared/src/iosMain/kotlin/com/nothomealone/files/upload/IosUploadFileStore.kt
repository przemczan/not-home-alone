package com.nothomealone.files.upload

import com.nothomealone.files.deleteAll
import com.nothomealone.platform.appCacheFolder
import io.ktor.utils.io.ByteReadChannel
import io.ktor.utils.io.writeFully
import io.ktor.utils.io.writer
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.addressOf
import kotlinx.cinterop.convert
import kotlinx.cinterop.usePinned
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.IO
import kotlinx.coroutines.withContext
import kotlinx.io.IOException
import kotlinx.io.files.FileNotFoundException
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import platform.UniformTypeIdentifiers.UTType
import platform.posix.SEEK_SET
import platform.posix.fclose
import platform.posix.ferror
import platform.posix.fopen
import platform.posix.fread
import platform.posix.fseeko
import kotlin.uuid.Uuid

/**
 * The [UploadFileStore] on iOS. A picked file is already the app's own copy ([PickedCopies]), and a photo from the
 * library becomes one here ([PickedPhotos]), so it is moved into `Caches/chat-uploads/`, under a new name keeping its
 * extension.
 */
internal class IosUploadFileStore : UploadFileStore {
    private val folder = Path(appCacheFolder, "chat-uploads")

    init {
        // Whatever the app was closed over: no picker outlives it to ask for them.
        PickedCopies.deleteAll()
    }

    override suspend fun describe(file: PickedFile): FileDescription = withContext(Dispatchers.IO) { describe(Path(file.uri)) }

    override suspend fun copyIn(file: PickedFile): CachedFile =
        withContext(Dispatchers.IO) {
            val picked = PickedPhotos.take(file.uri)?.let { copyOf(it) } ?: Path(file.uri)
            try {
                val description = describe(picked)
                SystemFileSystem.createDirectories(folder)
                val copy = Path(folder, "${Uuid.random()}${extensionOf(description)}")
                SystemFileSystem.atomicMove(picked, copy)
                CachedFile(copy.toString(), description)
            } finally {
                PickedCopies.delete(picked)
            }
        }

    override fun read(
        path: String,
        from: Long,
    ): ByteReadChannel {
        val file = locate(path)
        if (!SystemFileSystem.exists(Path(file))) throw CachedCopyMissingException(path)
        return CoroutineScope(
            Dispatchers.IO,
        ).writer { writeFile(file, from) { buffer, size -> channel.writeFully(buffer, 0, size) } }.channel
    }

    override fun locate(path: String): String = Path(folder, Path(path).name).toString()

    override suspend fun delete(path: String) {
        withContext(Dispatchers.IO) { SystemFileSystem.delete(Path(locate(path)), mustExist = false) }
    }

    override suspend fun deleteAll() {
        withContext(Dispatchers.IO) {
            deleteAll(folder)
            PickedPhotos.forgetAll()
            PickedCopies.deleteAll()
        }
    }

    private fun describe(file: Path): FileDescription {
        val size =
            SystemFileSystem.metadataOrNull(file)?.takeIf { it.isRegularFile }?.size ?: throw FileNotFoundException("No file at $file")
        val mediaType = UTType.typeWithFilenameExtension(file.name.substringAfterLast('.', ""))?.preferredMIMEType
        return FileDescription(name = file.name, mediaType = mediaType ?: DEFAULT_MEDIA_TYPE, size = size)
    }

    /** The name's extension with its dot; none when it has none. */
    private fun extensionOf(description: FileDescription): String {
        val extension = description.name.substringAfterLast('.', "")
        return if (extension.isEmpty() || extension.length > MAX_EXTENSION) "" else ".$extension"
    }

    private companion object {
        const val DEFAULT_MEDIA_TYPE = "application/octet-stream"

        /** Longer than this, what follows the last dot is part of the name, not an extension. */
        const val MAX_EXTENSION = 10
    }
}

/** Gives [write] the file at [path] from byte [from] on, a buffer at a time; the buffer is used again after each. */
@OptIn(ExperimentalForeignApi::class)
private suspend fun writeFile(
    path: String,
    from: Long,
    write: suspend (buffer: ByteArray, size: Int) -> Unit,
) {
    val file = fopen(path, "rb") ?: throw CachedCopyMissingException(path)
    try {
        if (fseeko(file, from, SEEK_SET) != 0) throw IOException("$path has no byte $from")
        val buffer = ByteArray(READ_BUFFER)
        while (true) {
            val size = buffer.usePinned { fread(it.addressOf(0), 1u, READ_BUFFER.convert(), file) }.toInt()
            if (size > 0) write(buffer, size)
            if (size < READ_BUFFER) break
        }
        if (ferror(file) != 0) throw IOException("$path can't be read")
    } finally {
        fclose(file)
    }
}

private const val READ_BUFFER = 64 * 1024
