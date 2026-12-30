package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.platform.AppForeground
import com.nothomealone.platform.NetworkMonitor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.runningFold
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/**
 * Starts and stops the `location` service from the app (docs/location/android.md#the-location-service).
 * It starts when the member, signed in with edit on location, shares, or their own reminders or connections need it, as the
 * [SharingCheck] tells, so a
 * Child without control shares as soon as the app opens; unless the location permission was revoked, which
 * [PhoneStateReporter] tells the server instead. It stops on sign-out, below edit, and with the module off.
 * A service already running is asked to check again ([SharingRecheck]), and a pause or stop set elsewhere reaches it
 * in an upload's answer.
 *
 * The app's root runs it with [run] (App.kt); a check that fails, such as offline, is tried again when the
 * connection comes back. Each return to the foreground checks again, as sharing may have been switched on on
 * another device; so does the live event that tells an open app of such a change; and once a pause the phone learnt of ends ([PauseEnd]), it
 * checks then. The sharing switch calls [switchedOn], and a pause or a stop on this phone [switchedOff]. The
 * member's own reminders call [privateUseChanged], and [startForPrivateUse] once Android lets the app.
 */
class LocationSharingStarter(
    private val session: StateFlow<SessionState>,
    private val enabledModules: EnabledModules,
    private val sharingCheck: SharingCheck,
    private val phoneLocation: PhoneLocationMonitor,
    private val phoneState: PhoneStateReporter,
    private val service: LocationServiceControl,
    private val networkMonitor: NetworkMonitor,
    private val foreground: AppForeground,
    private val pauseEnd: PauseEnd,
    private val queue: LocationQueueDao,
    private val recheck: SharingRecheck,
    /** The live event that the member's own location settings changed, on any of their devices. */
    private val ownLocationChanged: Flow<Unit>,
    private val clock: Clock,
) {
    /** Counts the checks asked for here, so each makes a new one. */
    private val asked = MutableStateFlow(0)

    /** Follows the session and the member's access until cancelled. */
    suspend fun run() {
        val memberId = session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged()
        val online = networkMonitor.network.map { it != null }.distinctUntilChanged()
        // Counts the returns to the foreground after the first state and the changes heard of, so each one makes a new check.
        val prompts =
            merge(
                foreground.inForeground
                    .drop(1)
                    .filter { it }
                    .map {},
                ownLocationChanged,
            ).runningFold(0) { count, _ -> count + 1 }
        combine(
            memberId,
            enabledModules.accessOf(ModuleKeys.LOCATION),
            online,
            prompts,
            asked,
        ) { member, access, isOnline, prompted, asked ->
            Check(member, access, isOnline, prompted, asked)
        }.distinctUntilChanged()
            .collectLatest { check ->
                apply(check)
                if (check.mayStart) startWhenPauseEnds()
            }
    }

    /** The member switched sharing on: the service starts at once, and no pause is left to wake from. */
    fun switchedOn() {
        pauseEnd.forget()
        startOrCheckAgain()
    }

    /**
     * The one location switch went on: no pause is left to wake from, and the service starts at once where the phone
     * [phoneSends] for anything; else it finds out for itself, so its notification doesn't show for nothing.
     */
    fun turnedOn(phoneSends: Boolean) {
        pauseEnd.forget()
        if (phoneSends) startOrCheckAgain() else privateUseChanged()
    }

    /** What the phone sends for beside sharing changed, such as the member's own reminders: it may have to start, or stop. */
    fun privateUseChanged() = asked.update { it + 1 }

    /** The member lets their own reminders or connections use their location, and the phone lets the app: the service starts at once. */
    fun startForPrivateUse() = startOrCheckAgain()

    private fun startOrCheckAgain() {
        service.start()
        recheck.ask()
    }

    /**
     * The member paused or stopped on this phone, or left nobody to see them: the service stops at once rather than at
     * its next upload's answer, a "locate now" run with it, and what it queued goes unsent, as the server would refuse
     * it. A pause, until [pausedUntil], starts it again when it ends; own reminders or connections that need it start it again for them
     * alone, with nothing left from before.
     */
    suspend fun switchedOff(pausedUntil: Instant?) {
        pauseEnd.pausedUntil(pausedUntil)
        service.stop()
        // Cleared once it stopped, so a fix it took meanwhile doesn't stay behind.
        withTimeoutOrNull(STOP_WAIT) { service.running.first { !it } }
        queue.clear()
        privateUseChanged()
    }

    private suspend fun apply(check: Check) {
        when {
            check.memberId == null -> {
                if (session.value != SessionState.Starting) service.stop()
            }

            // Not known yet: what runs stays as it is.
            check.access == null -> {}

            !check.mayEdit -> {
                service.stop()
                pauseEnd.forget()
            }

            check.online -> {
                checkAgain()
            }
        }
    }

    /** Checks again when the pause the phone learnt of last ends. */
    private suspend fun startWhenPauseEnds() {
        pauseEnd.at.collectLatest { end ->
            // No pause, or one that ended already, which the check just before saw.
            if (end == null || end <= clock.now()) return@collectLatest
            // Again until the clock says so: a delay may end a moment before the wall clock gets there.
            while (true) {
                val wait = end - clock.now()
                if (wait <= Duration.ZERO) break
                delay(wait)
            }
            checkAgain()
        }
    }

    /** The running service checks for itself; else it starts if it may send. */
    private suspend fun checkAgain() {
        if (service.running.value) recheck.ask() else startIfMaySend()
    }

    private suspend fun startIfMaySend() {
        try {
            when {
                sharingCheck.check() is SharingVerdict.Stop -> {}

                phoneLocation.state.value == PhoneLocationState.PermissionRevoked -> {
                    phoneState.report(PhoneLocationState.PermissionRevoked)
                }

                else -> {
                    service.start()
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Checked again when the connection comes back.
        }
    }

    private data class Check(
        val memberId: String?,
        val access: ModuleAccess?,
        val online: Boolean,
        /** How many times the app came back to the foreground or heard of a change, so each one checks again. */
        val prompts: Int,
        /** How many checks were asked for here. */
        val asked: Int,
    ) {
        val mayEdit: Boolean get() = (access as? ModuleAccess.Open)?.permission == ModulePermission.Edit

        /** Signed in with edit and online: the service may start, now or when a pause ends. */
        val mayStart: Boolean get() = memberId != null && mayEdit && online
    }

    private companion object {
        /** How long a stop waits for the service to end before clearing what it queued anyway. */
        val STOP_WAIT = 5.seconds
    }
}
