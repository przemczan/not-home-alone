package com.nothomealone.location.phone

import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * When the member's pause ends, as this phone last learnt it, so sharing starts again then
 * (docs/location/android.md#the-location-service). The phone learns it when the member pauses here, and from the
 * server whenever the [SharingCheck] finds sharing paused, as after an upload's answer saying so. The [alarm] wakes
 * the app then, closed too; while the app runs, [LocationSharingStarter] waits for [at] itself. A stop, sharing off,
 * losing edit and sign-out forget it.
 */
class PauseEnd(
    private val alarm: PauseEndAlarm,
    private val clock: Clock,
) : SignOutCleaner {
    private val end = MutableStateFlow<Instant?>(null)

    /** The end of the pause; null with no pause, or once sharing is known to be on again. */
    val at: StateFlow<Instant?> = end.asStateFlow()

    /** Sharing is paused until [until]; null, or a time that passed, when it isn't paused. */
    fun pausedUntil(until: Instant?) {
        val ahead = until?.takeIf { it > clock.now() }
        end.value = ahead
        if (ahead != null) alarm.set(ahead) else alarm.cancel()
    }

    /** No pause to wake from any more: sharing is on or off, or the member may not share. */
    fun forget() = pausedUntil(null)

    override suspend fun clear() = forget()
}
