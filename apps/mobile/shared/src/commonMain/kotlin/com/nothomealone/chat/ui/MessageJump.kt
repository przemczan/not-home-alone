package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.seconds

/** How long a message brought into view stays highlighted, as the web's show-message.ts. */
internal val HIGHLIGHT_SHOWN = 2.seconds

/**
 * Bringing a message into view from its quote or its pin (the web's show-message.ts): [jumpTo] asks the
 * list for it, which loads older pages until it is there, scrolls to it and [highlight]s it briefly.
 */
@Stable
internal class MessageJumpState {
    /** The message the list is to bring into view; null once it did, or found it nowhere. */
    var pending: String? by mutableStateOf(null)
        private set

    /** The message ringed now, if any. */
    var highlighted: String? by mutableStateOf(null)
        private set

    fun jumpTo(messageId: String) {
        pending = messageId
    }

    /** The list brought [messageId] into view, or gave up on it when null. */
    fun done(messageId: String?) {
        pending = null
        if (messageId != null) highlighted = messageId
    }

    fun clearHighlight() {
        highlighted = null
    }
}

@Composable
internal fun rememberMessageJumpState(): MessageJumpState {
    val state = remember { MessageJumpState() }
    LaunchedEffect(state.highlighted) {
        if (state.highlighted != null) {
            delay(HIGHLIGHT_SHOWN)
            state.clearHighlight()
        }
    }
    return state
}
