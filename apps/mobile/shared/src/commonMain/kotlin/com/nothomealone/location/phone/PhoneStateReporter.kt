package com.nothomealone.location.phone

import com.nothomealone.api.models.SetLocationPhoneStateRequest
import com.nothomealone.auth.SessionState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.time.Clock

/**
 * Tells the server what the phone sees of its own location, through `PUT /api/v1/location/phone-state`,
 * when it changes (docs/location/android.md#the-location-service): for a Child without control, location
 * switched off or the permission revoked shows on the map and notifies the Parents. It remembers in memory
 * what it last sent for which member, so the same state goes once; one that failed to go waits for [flush],
 * which the location service calls after an upload succeeds and when the connection comes back.
 */
class PhoneStateReporter(
    private val api: LocationPhoneApi,
    private val session: StateFlow<SessionState>,
    private val journal: LocationJournal,
    private val clock: Clock,
) {
    private val lock = Mutex()
    private var wanted: Sent? = null
    private var sent: Sent? = null

    /** Sends [state] unless it was the last sent for the member signed in now. */
    suspend fun report(state: PhoneLocationState) {
        val memberId = (session.value as? SessionState.SignedIn)?.member?.id ?: return
        lock.withLock { wanted = Sent(memberId, state) }
        flush()
    }

    /** Sends the state that failed to go before, if any. */
    suspend fun flush() {
        lock.withLock {
            val state = wanted ?: return
            if (state == sent) return
            try {
                api.setPhoneState(state.state.toRequest())
                sent = state
                journal.record(JournalEvent.PhoneStateSent(clock.now(), state.state))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Kept in [wanted]: the next flush sends it.
            }
        }
    }

    private data class Sent(
        val memberId: String,
        val state: PhoneLocationState,
    )
}

private fun PhoneLocationState.toRequest(): SetLocationPhoneStateRequest.State =
    when (this) {
        PhoneLocationState.Ok -> SetLocationPhoneStateRequest.State.ok
        PhoneLocationState.LocationOff -> SetLocationPhoneStateRequest.State.locationMinusOff
        PhoneLocationState.PermissionRevoked -> SetLocationPhoneStateRequest.State.permissionMinusRevoked
    }
