package com.nothomealone.live

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * The live events as they arrive, for the few that change no query, such as `chat.typing`, whose
 * screens keep a small in-memory store of their own (as the web's `liveHandlers`). Everything else
 * reaches the screens through the QueryCache's invalidations, never through this stream.
 */
class LiveEventStream {
    // Never suspends the socket: a listener too slow for a burst loses the oldest, which only ever
    // show for a few seconds anyway.
    private val shared = MutableSharedFlow<LiveEvent>(extraBufferCapacity = BUFFERED_EVENTS, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    val events: SharedFlow<LiveEvent> = shared.asSharedFlow()

    fun emit(event: LiveEvent) {
        shared.tryEmit(event)
    }

    private companion object {
        const val BUFFERED_EVENTS = 64
    }
}
