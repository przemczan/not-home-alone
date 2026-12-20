package com.nothomealone.location.phone

import com.nothomealone.auth.SessionState
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.platform.NetworkMonitor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map

/**
 * Starts and stops the `location` service from the app (docs/location/android.md#the-location-service).
 * It starts when the member, signed in with edit on location, may share as the [SharingCheck] tells, so a
 * Child without control shares as soon as the app opens; unless the location permission was revoked, which
 * [PhoneStateReporter] tells the server instead. It stops on sign-out, below edit, and with the module off.
 * A service already running checks for itself, and a pause or stop set elsewhere reaches it in an upload's
 * answer, which ends it there.
 *
 * The app's root runs it with [run] (App.kt); a check that fails, such as offline, is tried again when the
 * connection comes back. The sharing switch calls [switchedOn].
 */
class LocationSharingStarter(
    private val session: StateFlow<SessionState>,
    private val enabledModules: EnabledModules,
    private val sharingCheck: SharingCheck,
    private val phoneLocation: PhoneLocationMonitor,
    private val phoneState: PhoneStateReporter,
    private val service: LocationServiceControl,
    private val networkMonitor: NetworkMonitor,
) {
    /** Follows the session and the member's access until cancelled. */
    suspend fun run() {
        val memberId = session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged()
        val online = networkMonitor.network.map { it != null }.distinctUntilChanged()
        combine(memberId, enabledModules.accessOf(ModuleKeys.LOCATION), online) { member, access, isOnline ->
            Check(member, access, isOnline)
        }.distinctUntilChanged()
            .collectLatest { apply(it) }
    }

    /** The member switched sharing on: the service starts at once. */
    fun switchedOn() = service.start()

    private suspend fun apply(check: Check) {
        when {
            check.memberId == null -> {
                if (session.value != SessionState.Starting) service.stop()
            }

            // Not known yet: what runs stays as it is.
            check.access == null -> {}

            (check.access as? ModuleAccess.Open)?.permission != ModulePermission.Edit -> {
                service.stop()
            }

            check.online && !service.running.value -> {
                startIfSharing()
            }
        }
    }

    private suspend fun startIfSharing() {
        try {
            when {
                sharingCheck.whyNot() != null -> {}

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
    )
}
