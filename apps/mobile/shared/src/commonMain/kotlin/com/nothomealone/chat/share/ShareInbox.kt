package com.nothomealone.chat.share

import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.PickedFile
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow

/**
 * What another app shared through Android's share sheet (design 7.8): its [files], at most
 * [MAX_FILES_PER_MESSAGE], and its [text]. [leftOut] counts the files past that limit, which Send to tells
 * the member about.
 */
data class SharedContent(
    val files: List<PickedFile>,
    val text: String?,
    val leftOut: Int = 0,
) {
    companion object {
        /** [files] and [text] as shared, the files cut to [MAX_FILES_PER_MESSAGE]; null when nothing usable came. */
        fun of(
            files: List<PickedFile>,
            text: String?,
        ): SharedContent? {
            val shownText = text?.takeIf { it.isNotBlank() }
            if (files.isEmpty() && shownText == null) return null
            return SharedContent(
                files = files.take(MAX_FILES_PER_MESSAGE),
                text = shownText,
                leftOut = (files.size - MAX_FILES_PER_MESSAGE).coerceAtLeast(0),
            )
        }
    }
}

/**
 * The share the app was opened with, which waits here until it is sent or closed: the activity delivers it,
 * and the signed-in shell shows Send to for it (design 7.8). Signed out, it waits through the sign-in, so
 * the shell finds it once the member is in. It lives as long as the process; the activity keeps it in its
 * saved state too, for a process Android ends meanwhile.
 */
class ShareInbox {
    private val share = MutableStateFlow<SharedContent?>(null)
    private val leaving = Channel<Unit>(Channel.CONFLATED)

    /** The share waiting for Send to, null with none. */
    val pending: StateFlow<SharedContent?> = share.asStateFlow()

    /** Each Close of Send to, on which the activity goes back to the app that shared. */
    val leaves: Flow<Unit> = leaving.receiveAsFlow()

    /** A new share, which replaces one still waiting. */
    fun deliver(content: SharedContent) {
        share.value = content
    }

    /** The share was sent: nothing waits any more, and the member stays in the app. */
    fun sent() {
        share.value = null
    }

    /** Close or back on Send to: the share goes, unsent, and the member goes back to the app that shared. */
    fun dismiss() {
        share.value = null
        leaving.trySend(Unit)
    }
}
