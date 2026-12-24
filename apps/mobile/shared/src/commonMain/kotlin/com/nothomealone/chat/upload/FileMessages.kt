package com.nothomealone.chat.upload

import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadQueue
import com.nothomealone.files.upload.UploadState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** At most this many files go in one message (docs/chat/decisions/0013). */
const val MAX_FILES_PER_MESSAGE: Int = 10

/** The files on their way into one conversation, which its screen lists under "Being sent". */
data class FilesBeingSent(
    /** In the order they were picked, each until its message is posted. */
    val uploads: List<Upload> = emptyList(),
    /** Files picked are still being copied into the cache, before they join [uploads]. */
    val coming: Boolean = false,
    /** Every file is on the server, but the message with them couldn't be posted: it waits for "Try again". */
    val postFailed: Boolean = false,
)

/**
 * Sends picked files by themselves: they go to the [UploadQueue] at once, and once every one of the
 * conversation's is uploaded, one message is posted with them, apart from what the member writes meanwhile.
 * It works in the app's [scope], so leaving the screen stops nothing. Files picked before the message went
 * join it, up to [MAX_FILES_PER_MESSAGE].
 *
 * One file that fails holds the message until the member tries it again or stops it. A failed post isn't
 * tried again by itself, as only the member knows whether it should still go. Once every file of a message is
 * stopped, its text and its reply go too, so they never join files picked later.
 */
class FileMessages(
    private val repository: ChatRepository,
    private val uploadQueue: UploadQueue,
    private val scope: CoroutineScope,
) : SignOutCleaner {
    private val waiting = MutableStateFlow<Map<String, WaitingMessage>>(emptyMap())
    private val watches = mutableMapOf<String, Job>()
    private val watching = Mutex()

    /** What is being sent in [conversationId]; files a killed app left go once they are uploaded too. */
    fun beingSent(conversationId: String): Flow<FilesBeingSent> =
        combine(uploadQueue.uploads(conversationId), waitingIn(conversationId)) { uploads, message ->
            FilesBeingSent(uploads.filterNot { it.id in message.sent }, message.coming > 0, message.postFailed)
        }.distinctUntilChanged()

    /**
     * Sends [files] with [text], as a reply to [replyToId] when given. Returns how many were left out, as a
     * message takes [MAX_FILES_PER_MESSAGE]; with no room for any, nothing is sent. Throws when they can't be copied into the cache.
     */
    suspend fun send(
        conversationId: String,
        files: List<PickedFile>,
        text: String = "",
        replyToId: String? = null,
    ): Int {
        watch(conversationId)
        val message = waitingIn(conversationId).first()
        val joined = uploadQueue.uploads(conversationId).first().count { it.id !in message.sent && it.id !in message.posting }
        val taken = files.take((MAX_FILES_PER_MESSAGE - joined - message.coming).coerceAtLeast(0))
        if (taken.isEmpty()) return files.size
        change(conversationId) {
            val joining = if (joined == 0 && it.coming == 0) it.copy(text = "", replyToId = null) else it
            joining.copy(coming = joining.coming + taken.size)
        }
        // In the app's scope, so leaving the screen doesn't lose files half copied.
        val copied =
            scope.async {
                runCatching {
                    uploadQueue.add(
                        conversationId,
                        taken,
                    )
                }.also { added(conversationId, taken.size, it.isSuccess, text, replyToId) }
            }
        copied.await().getOrThrow()
        return files.size - taken.size
    }

    private fun added(
        conversationId: String,
        count: Int,
        copied: Boolean,
        text: String,
        replyToId: String?,
    ) = change(conversationId) {
        val left = it.copy(coming = it.coming - count)
        if (copied) left.copy(text = joinLines(it.text, text), replyToId = replyToId ?: it.replyToId, postFailed = false) else left
    }

    /** "Try again" on a message that couldn't be posted. */
    fun tryAgain(conversationId: String) = change(conversationId) { it.copy(postFailed = false) }

    /** Posts [conversationId]'s message whenever its files are ready, for as long as the app runs. */
    suspend fun watch(conversationId: String) =
        watching.withLock {
            if (watches[conversationId]?.isActive == true) return@withLock
            watches[conversationId] =
                scope.launch {
                    combine(uploadQueue.uploads(conversationId), waitingIn(conversationId)) { uploads, message ->
                        val left = uploads.filterNot { it.id in message.sent }
                        // More than a message takes, when others were picked during a post that failed: the rest go in the next.
                        if (message.isReadyWith(left)) left.take(MAX_FILES_PER_MESSAGE) else emptyList()
                    }.collect { ready -> if (ready.isNotEmpty()) post(conversationId, ready) }
                }
        }

    private suspend fun post(
        conversationId: String,
        uploads: List<Upload>,
    ) {
        val message = waiting.value[conversationId] ?: WaitingMessage()
        val ids = uploads.map { it.id }
        // The value collected may be from before the last post.
        if (ids.any { it in message.sent } || !message.isReadyWith(uploads)) return
        val fileIds = uploads.mapNotNull { (it.state as? UploadState.Uploaded)?.fileId }
        change(conversationId) { it.copy(posting = ids.toSet(), text = "", replyToId = null) }
        try {
            repository.postMessage(conversationId, message.text, message.replyToId, fileIds)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            change(conversationId) {
                it.copy(
                    posting = emptySet(),
                    text = joinLines(message.text, it.text),
                    replyToId = message.replyToId ?: it.replyToId,
                    postFailed = true,
                )
            }
            return
        }
        // Marked first: the queue lets go of them a moment later, and they must not be posted twice.
        change(conversationId) { it.copy(posting = emptySet(), sent = it.sent + ids) }
        uploadQueue.sent(conversationId, ids)
    }

    override suspend fun clear() {
        watching.withLock {
            watches.values.forEach { it.cancel() }
            watches.clear()
        }
        waiting.value = emptyMap()
    }

    private fun waitingIn(conversationId: String): Flow<WaitingMessage> =
        waiting.map { it[conversationId] ?: WaitingMessage() }.distinctUntilChanged()

    private fun change(
        conversationId: String,
        change: (WaitingMessage) -> WaitingMessage,
    ) = waiting.update { it + (conversationId to change(it[conversationId] ?: WaitingMessage())) }

    private fun joinLines(
        first: String,
        second: String,
    ): String = listOf(first, second).filter { it.isNotBlank() }.joinToString("\n")

    /** The message the conversation's files go with. */
    private data class WaitingMessage(
        val text: String = "",
        val replyToId: String? = null,
        /** How many files are still being copied into the cache. */
        val coming: Int = 0,
        val posting: Set<String> = emptySet(),
        /** The uploads already posted, which the queue may still name for a moment. */
        val sent: Set<String> = emptySet(),
        val postFailed: Boolean = false,
    ) {
        fun isReadyWith(uploads: List<Upload>): Boolean =
            coming == 0 && posting.isEmpty() && !postFailed && uploads.isNotEmpty() && uploads.all { it.state is UploadState.Uploaded }
    }
}
