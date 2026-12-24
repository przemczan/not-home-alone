package com.nothomealone.files.upload

import com.nothomealone.files.upload.CachedFile
import com.nothomealone.files.upload.FileDescription
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadFileStore
import io.ktor.utils.io.ByteReadChannel

/**
 * An [UploadFileStore] for Send to's tests: a file is named by its URI's last segment, a video by `.mp4`
 * and anything else a JPEG photo, each 2.4 MB. A URI in [unreadable] can't be read, as when the sharing
 * app's grant is gone. It copies nothing, as the [FakeUploadQueue] never asks.
 */
class FakeUploadFileStore : UploadFileStore {
    val unreadable = mutableSetOf<String>()

    override suspend fun describe(file: PickedFile): FileDescription {
        if (file.uri in unreadable) throw SecurityException("No grant for ${file.uri}")
        val name = file.uri.substringAfterLast('/')
        val mediaType = if (name.endsWith(".mp4")) "video/mp4" else "image/jpeg"
        return FileDescription(name = name, mediaType = mediaType, size = 2_516_582)
    }

    override suspend fun copyIn(file: PickedFile): CachedFile = error("The queue copies")

    override fun read(
        path: String,
        from: Long,
    ): ByteReadChannel = error("The queue reads")

    override suspend fun delete(path: String) {}

    override suspend fun deleteAll() {}
}
