package com.nothomealone.files.upload

import kotlinx.coroutines.flow.Flow

/**
 * A file in a tray, from the moment it is picked until what it is for has it: a message, or a document. [tray]
 * names what the file is for, such as a conversation's id. [id] is the phone's own, kept across a restart.
 */
data class Upload(
    val id: String,
    val tray: String,
    val name: String,
    val mediaType: String,
    val size: Long,
    val state: UploadState,
    /** The cached copy on the phone, which a row draws an image's thumbnail from. */
    val cachedPath: String,
)

/** Where an upload stands, as its row shows it. */
sealed interface UploadState {
    /** Queued behind the two running uploads: "Waiting, 38 MB". */
    data object Waiting : UploadState

    /** Sending: a bar with the percentage of [sentBytes]. */
    data class Uploading(
        val sentBytes: Long,
    ) : UploadState

    /** The signal was lost: "Paused, 2.9 MB". It goes on by itself once the phone is online again. */
    data class Paused(
        val sentBytes: Long,
    ) : UploadState

    /** Every byte is on the server: "Uploaded, 3.1 MB"; [fileId] is the stored file. */
    data class Uploaded(
        val fileId: String,
    ) : UploadState

    /** Refused or broken: the row says why and offers Retry where a retry can work. */
    data class Failed(
        val failure: UploadFailure,
    ) : UploadState
}

/** Why an upload failed. */
sealed interface UploadFailure {
    /** Whether Retry is offered: a 413 would fail the same way, so only Remove is. */
    val retryable: Boolean

    /** 413: over the instance's limit; [maxSize] in bytes from `Tus-Max-Size`, null when it wasn't sent. */
    data class TooLarge(
        val maxSize: Long?,
    ) : UploadFailure {
        override val retryable: Boolean get() = false
    }

    /** 507: the server's free space is under its reserve; an admin frees some. */
    data object StorageNearlyFull : UploadFailure {
        override val retryable: Boolean get() = true
    }

    /** Anything else, such as a busy server (503) or an upload the server forgot: "Upload failed". */
    data object Failed : UploadFailure {
        override val retryable: Boolean get() = true
    }
}

/**
 * The phone's uploads (docs/mobile-app/decisions/0005, 0006): each file is copied into the app's cache
 * first, then sent through tus two at a time, the rest waiting. Each upload's location, copy and offset are
 * kept in Room, so a lost signal only pauses it and an app killed by Android resumes it on its next start,
 * from the server's offset, until the server's `Upload-Expires`.
 */
interface UploadQueue {
    /** [tray]'s tray, in the order the files were picked. */
    fun uploads(tray: String): Flow<List<Upload>>

    /** The largest file the server takes, in bytes, once a 413 has said it; null until then. */
    val maxFileSize: Flow<Long?>

    /**
     * Copies [files] into the cache and queues them in [tray]'s tray, after what is there. The
     * caller keeps the tray within its limit.
     */
    suspend fun add(
        tray: String,
        files: List<PickedFile>,
    )

    /** Queues a failed upload again, from the offset the server holds. */
    fun retry(uploadId: String)

    /** X: cancels a running upload with tus `DELETE`, or takes a finished or failed one out of the tray. */
    fun remove(uploadId: String)

    /**
     * Once the server has what [tray]'s files are for: empties the tray and deletes the cached
     * copies. Only the uploads in [uploadIds] go, so a file picked meanwhile stays.
     */
    suspend fun sent(
        tray: String,
        uploadIds: List<String>,
    )

    /**
     * Removes every upload in the trays whose name starts with [prefix], but for the tray [except], with those a
     * killed app left: the files of forms nobody will go on with.
     */
    suspend fun discardTrays(
        prefix: String,
        except: String? = null,
    )

    /** Picks up the uploads a killed app left, from their Room rows; called once when the app starts. */
    suspend fun resume()
}
