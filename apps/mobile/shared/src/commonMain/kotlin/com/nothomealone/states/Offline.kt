package com.nothomealone.states

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import org.koin.compose.koinInject
import kotlin.time.Clock
import kotlin.time.Instant

/** The phone is offline, and its content dates from [since]: when it lost the connection, null if it started without one. */
data class Offline(
    val since: Instant?,
)

/** Whether the phone is offline (docs/mobile-app/decisions/0017), for the screens' status lines and [OfflineGuard]. */
class OfflineState(
    private val networkMonitor: NetworkMonitor,
    private val clock: Clock = Clock.System,
) {
    val isOffline: Boolean get() = networkMonitor.network.value == null

    private var seenOnline = false
    private var offlineSince: Instant? = null

    /**
     * Offline and since when; null while online. The time is the first moment a collector saw the phone
     * offline after it had been online, kept for every screen after it, so switching tabs keeps it.
     */
    val offline: Flow<Offline?>
        get() = networkMonitor.network.map { network -> observe(online = network != null) }.distinctUntilChanged()

    private fun observe(online: Boolean): Offline? {
        if (online) {
            seenOnline = true
            offlineSince = null
            return null
        }
        if (offlineSince == null && seenOnline) offlineSince = clock.now()
        return Offline(since = offlineSince)
    }
}

/**
 * What a read-only-offline module asks before an action that changes something: while
 * [isOffline] the action shows disabled, and [guard] shows the module's "You're offline…" snackbar instead
 * of acting. Made with [rememberOfflineGuard].
 */
@Stable
class OfflineGuard(
    val isOffline: StateFlow<Boolean>,
    private val scope: CoroutineScope,
    private val showOfflineSnackbar: suspend () -> Unit,
) {
    /** Runs [action] while online; offline, shows the snackbar instead. */
    fun guard(action: () -> Unit) {
        if (isOffline.value) scope.launch { showOfflineSnackbar() } else action()
    }
}

/**
 * An [OfflineGuard] for one screen: [message] is the module's own line, such as "You're offline. Notes can be
 * edited when you're back online.", shown on the screen's [snackbarHostState].
 */
@Composable
fun rememberOfflineGuard(
    snackbarHostState: SnackbarHostState,
    message: String,
    offlineState: OfflineState = koinInject(),
): OfflineGuard {
    val scope = rememberCoroutineScope()
    val currentMessage by rememberUpdatedState(message)
    return remember(snackbarHostState, offlineState) {
        val isOffline =
            offlineState.offline
                .map { it != null }
                .stateIn(scope, SharingStarted.Eagerly, offlineState.isOffline)
        OfflineGuard(isOffline, scope) { snackbarHostState.show(currentMessage) }
    }
}
