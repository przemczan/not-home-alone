package com.nothomealone.location.setup

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.snapshotFlow
import com.nothomealone.applock.LocalAppLockState
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.launch
import org.koin.compose.koinInject
import kotlin.time.Duration.Companion.seconds

/**
 * The permission set-up for what was allowed away from this phone: the first time the app opens while the phone is to send
 * for it, the steps open by themselves, once on this install (docs/location/android.md#permissions-in-steps). That is the
 * sharing of a Child without control, who never switches it on themselves, a member's yes to connections on the web, and
 * the one location switch turned on elsewhere (docs/location/decisions/0012-one-location-switch.md#the-phone-doesnt-allow-location).
 */
class StepsOnFirstOpen(
    private val phone: PhoneSetup,
    private val session: Flow<SessionState>,
    /** Whether this phone should share for a Child without control; read only while a Child is signed in. */
    private val childShares: Flow<Boolean>,
    /** Whether this phone should send for connections while the member doesn't share; read only while a step is due. */
    private val sendsForConnections: Flow<Boolean>,
    /** Whether the one location switch is on and anything needs this phone to send; read only while location isn't allowed. */
    private val sendsForAnyUse: Flow<Boolean>,
) {
    /**
     * Waits for each use on its own, as any of them may never come, then pushes its steps on [navigator] while any is due,
     * once [untilSeen] returns: nothing opens by itself under the app lock.
     */
    suspend fun run(
        navigator: ShellNavigator,
        untilSeen: suspend () -> Unit = {},
    ) = coroutineScope {
        launch { openForChild(navigator, untilSeen) }
        launch { openForConnections(navigator, untilSeen) }
        launch { openForEveryUse(navigator, untilSeen) }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private suspend fun openForChild(
        navigator: ShellNavigator,
        untilSeen: suspend () -> Unit,
    ) {
        if (phone.stepsOpened(SetupUse.Sharing)) return
        session
            .map { (it as? SessionState.SignedIn)?.member?.role == MemberRole.Child }
            .distinctUntilChanged()
            .flatMapLatest { child -> if (child) childShares else flowOf(false) }
            .firstOrNull { it } ?: return
        untilSeen()
        if (dueSteps(phone.read()).isNotEmpty()) navigator.push(LocationSetupRoute())
        phone.recordStepsOpened(SetupUse.Sharing)
    }

    private suspend fun openForConnections(
        navigator: ShellNavigator,
        untilSeen: suspend () -> Unit,
    ) {
        if (!dueForConnections()) return
        sendsForConnections.firstOrNull { it } ?: return
        untilSeen()
        // Asked again: the member may have said yes on this phone meanwhile, which leads through the steps itself.
        if (!dueForConnections()) return
        phone.recordStepsOpened(SetupUse.Connections)
        navigator.push(LocationSetupRoute(connections = true))
    }

    /** Only where the phone doesn't allow location: "Not now" there changes nothing, as location is on already. */
    @OptIn(ExperimentalCoroutinesApi::class)
    private suspend fun openForEveryUse(
        navigator: ShellNavigator,
        untilSeen: suspend () -> Unit,
    ) {
        if (!dueForEveryUse()) return
        sendsForAnyUse
            .mapLatest { sends ->
                if (sends) delay(OWN_STEPS_FIRST)
                sends
            }.firstOrNull { it } ?: return
        untilSeen()
        if (!dueForEveryUse()) return
        phone.recordStepsOpened(SetupUse.EveryUse)
        navigator.push(LocationSetupRoute(everyUse = true))
    }

    private fun dueForEveryUse(): Boolean = !phone.stepsOpened(SetupUse.EveryUse) && !phone.read().location

    private fun dueForConnections(): Boolean = !phone.stepsOpened(SetupUse.Connections) && dueSteps(phone.read()).isNotEmpty()

    private companion object {
        /** A change made on this phone opens the steps itself, just after it is saved. */
        val OWN_STEPS_FIRST = 1.seconds
    }
}

/** Runs [StepsOnFirstOpen] while the signed-in shell shows; the shell draws it. */
@Composable
fun StepsOnFirstOpenSlot(
    navigator: ShellNavigator,
    steps: StepsOnFirstOpen = koinInject(),
) {
    val appLock = LocalAppLockState.current
    LaunchedEffect(navigator, appLock) {
        steps.run(navigator, untilSeen = { snapshotFlow { appLock.value.covers }.first { !it } })
    }
}
