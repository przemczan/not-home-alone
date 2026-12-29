package com.nothomealone.location.setup

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

/**
 * The permission set-up for what was allowed away from this phone: the first time the app opens while the phone is to send
 * for it, the steps open by themselves, once on this install (docs/location/android.md#permissions-in-steps). That is the
 * sharing of a Child without control, who never switches it on themselves, and a member's yes to connections on the web.
 */
class StepsOnFirstOpen(
    private val phone: PhoneSetup,
    private val session: Flow<SessionState>,
    /** Whether this phone should share for a Child without control; read only while a Child is signed in. */
    private val childShares: Flow<Boolean>,
    /** Whether this phone should send for connections while the member doesn't share; read only while a step is due. */
    private val sendsForConnections: Flow<Boolean>,
) {
    /** Waits for each use on its own, as either may never come, then pushes its steps on [navigator] while any is due. */
    suspend fun run(navigator: ShellNavigator) =
        coroutineScope {
            launch { openForChild(navigator) }
            launch { openForConnections(navigator) }
        }

    @OptIn(ExperimentalCoroutinesApi::class)
    private suspend fun openForChild(navigator: ShellNavigator) {
        if (phone.stepsOpened(SetupUse.Sharing)) return
        session
            .map { (it as? SessionState.SignedIn)?.member?.role == MemberRole.Child }
            .distinctUntilChanged()
            .flatMapLatest { child -> if (child) childShares else flowOf(false) }
            .firstOrNull { it } ?: return
        if (dueSteps(phone.read()).isNotEmpty()) navigator.push(LocationSetupRoute())
        phone.recordStepsOpened(SetupUse.Sharing)
    }

    private suspend fun openForConnections(navigator: ShellNavigator) {
        if (!dueForConnections()) return
        sendsForConnections.firstOrNull { it } ?: return
        // Asked again: the member may have said yes on this phone meanwhile, which leads through the steps itself.
        if (!dueForConnections()) return
        phone.recordStepsOpened(SetupUse.Connections)
        navigator.push(LocationSetupRoute(connections = true))
    }

    private fun dueForConnections(): Boolean = !phone.stepsOpened(SetupUse.Connections) && dueSteps(phone.read()).isNotEmpty()
}

/** Runs [StepsOnFirstOpen] while the signed-in shell shows; the shell draws it. */
@Composable
fun StepsOnFirstOpenSlot(
    navigator: ShellNavigator,
    steps: StepsOnFirstOpen = koinInject(),
) {
    LaunchedEffect(navigator) { steps.run(navigator) }
}
