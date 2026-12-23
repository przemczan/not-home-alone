package com.nothomealone.chat.upload

import kotlinx.coroutines.flow.Flow

/** At most this many files go in one message (docs/chat/decisions/0013). */
const val MAX_FILES_PER_MESSAGE: Int = 10

/**
 * A file in a conversation's tray, which its screen lists under "Being sent", from the moment it is picked
 * until its message is sent. [id] is the phone's own, kept across a restart; [sentBytes] is what the server confirmed.
 */
data class Upload(
    val id: String,
    val conversationId: String,
    val name: String,
    val mediaType: String,
    val size: Long,
    val state: UploadState,
    /** The cached copy on the phone, which a row draws an image's thumbnail from. */
    val cachedPath: String,
)

/** Where an upload stands, as its row under "Being sent" shows it. */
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

    /** Every byte is on the server: "Uploaded, 3.1 MB"; [fileId] goes with the message. */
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
    /** [conversationId]'s tray, in the order the files were picked. */
    fun uploads(conversationId: String): Flow<List<Upload>>

    /** The largest file the server takes, in bytes, once a 413 has said it; null until then. */
    val maxFileSize: Flow<Long?>

    /**
     * Copies [files] into the cache and queues them in [conversationId]'s tray, after what is there. The
     * caller keeps the tray within [MAX_FILES_PER_MESSAGE].
     */
    suspend fun add(
        conversationId: String,
        files: List<PickedFile>,
    )

    /** Queues a failed upload again, from the offset the server holds. */
    fun retry(uploadId: String)

    /** X: cancels a running upload with tus `DELETE`, or takes a finished or failed one out of the tray. */
    fun remove(uploadId: String)

    /**
     * Once [conversationId]'s message was posted with its files: empties the tray and deletes the cached
     * copies. Only the uploads in [uploadIds] go, so a file picked while the message was posting stays.
     */
    suspend fun sent(
        conversationId: String,
        uploadIds: List<String>,
    )

    /** Picks up the uploads a killed app left, from their Room rows; called once when the app starts. */
    suspend fun resume()
}
