package com.nothomealone.auth

import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * The links the app is opened with, such as the sign-in code's return: the activity delivers each, and
 * the sign-in flow reads them. The last link waits for its reader, as it can arrive before the screen
 * that reads it, when the process was restarted by the link itself.
 */
class AppLinkInbox {
    private val pending = MutableSharedFlow<String>(replay = 1)

    val links: SharedFlow<String> = pending.asSharedFlow()

    fun deliver(uri: String) {
        pending.tryEmit(uri)
    }

    /** Marks the waiting link handled, so it isn't read again. */
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    fun markHandled() = pending.resetReplayCache()
}
