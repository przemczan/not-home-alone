package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow
import kotlin.time.Clock
import kotlin.time.Instant

/** What [SharingResumption] found as the app was woken. */
enum class Resumed {
    /** The location service runs, or was asked to: whether the member may share is the server's to say. */
    Running,

    /** The member's pause goes on, and nothing needs their location until its end. */
    Paused,

    /** Nobody is signed in on this phone. */
    SignedOut,
}

/**
 * Goes on sharing when the platform wakes the app with no screen of its own open, on iOS
 * (docs/mobile-app/decisions/0038): the screens, and the [LocationSharingStarter] with them, may never have opened.
 */
class SharingResumption(
    private val session: StateFlow<SessionState>,
    /** Reads the kept session, in a new process. */
    private val restore: suspend () -> Unit,
    private val service: LocationServiceControl,
    private val check: SharingCheck,
    private val recheck: SharingRecheck,
    /** When the pause this phone last learnt of ends; null with none. */
    private val pauseEnd: () -> Instant?,
    private val clock: Clock,
) {
    /**
     * Starts the service unless it runs, or the member's pause goes on and the server doesn't say to send all the same, as
     * one older than the one location switch does for their own reminders. Throws when the kept session can't be read yet.
     */
    suspend fun resume(): Resumed {
        if (service.running.value) return Resumed.Running
        if (session.value == SessionState.Starting) restore()
        if (session.value !is SessionState.SignedIn) return Resumed.SignedOut
        // No position is taken before the server's word: a service that starts takes one at once.
        if (pauseEnd()?.let { it > clock.now() } == true && !maySend()) return Resumed.Paused
        service.start()
        recheck.ask()
        return Resumed.Running
    }

    /** No while the server can't be asked: the next wake-up asks again. */
    private suspend fun maySend(): Boolean =
        try {
            check.check() is SharingVerdict.Send
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
}
