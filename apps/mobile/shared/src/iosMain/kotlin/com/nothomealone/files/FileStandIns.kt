package com.nothomealone.files

import com.nothomealone.files.upload.CachedCopyMissingException
import com.nothomealone.files.upload.CachedFile
import com.nothomealone.files.upload.FileDescription
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadFileStore
import com.nothomealone.platform.TextSharer
import io.ktor.utils.io.ByteReadChannel

// Stand-ins until "Files, photos, camera and sharing on iOS" (docs/mobile-app/decisions/0033).

/** Saves, shares and opens nothing: each fails as a download that can't be written does, so the screens say so. */
internal object NoFileTransfers : FileTransfers {
    override suspend fun save(
        url: String,
        name: String,
        mediaType: String,
    ): SaveOutcome = notOnIosYet()

    override suspend fun share(
        url: String,
        name: String,
    ): Unit = notOnIosYet()

    override suspend fun open(
        url: String,
        name: String,
        mediaType: String,
    ): Boolean = notOnIosYet()

    override suspend fun deleteOpened() = Unit
}

/** Holds no copies; no picker gives it a file. */
internal object NoUploadFileStore : UploadFileStore {
    override suspend fun describe(file: PickedFile): FileDescription = notOnIosYet()

    override suspend fun copyIn(file: PickedFile): CachedFile = notOnIosYet()

    override fun read(
        path: String,
        from: Long,
    ): ByteReadChannel = throw CachedCopyMissingException(path)

    override suspend fun delete(path: String) = Unit

    override suspend fun deleteAll() = Unit
}

/** Nothing takes the text. */
internal object NoTextSharer : TextSharer {
    override fun share(text: String): Boolean = false
}

private fun notOnIosYet(): Nothing = throw IllegalStateException("Files aren't available on iOS yet")
