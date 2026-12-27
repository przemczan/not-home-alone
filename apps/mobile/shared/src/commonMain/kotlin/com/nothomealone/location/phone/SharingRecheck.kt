package com.nothomealone.location.phone

import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

/**
 * Asks the running [SharingSession] to make its [SharingCheck] again, as what the phone sends for may have changed:
 * sharing went on, a pause ended, or the member's own reminders changed. Nothing while none runs, as each run checks
 * when it starts.
 */
class SharingRecheck {
    private val requests = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    val asked: SharedFlow<Unit> = requests.asSharedFlow()

    fun ask() {
        requests.tryEmit(Unit)
    }
}
