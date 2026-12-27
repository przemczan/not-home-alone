package com.nothomealone.location.setup

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.location.LocationSetupRoute
import com.nothomealone.shell.ShellNavigator
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The permission set-up for a Child without control, who never switches sharing on themselves: the first time the app opens
 * while their sharing is set, the steps open by themselves (docs/location/android.md#the-location-service), once on
 * this install. After that, "Sharing may stop" names what is still missing.
 */
class StepsOnFirstOpen(
    private val phone: PhoneSetup,
    private val session: Flow<SessionState>,
    /** Whether this phone should share for a Child without control; read only while a Child is signed in. */
    private val childShares: Flow<Boolean>,
) {
    /** Waits until a Child without control should share, then pushes the steps on [navigator] while any is due. */
    @OptIn(ExperimentalCoroutinesApi::class)
    suspend fun run(navigator: ShellNavigator) {
        if (phone.stepsOpenedOnFirstOpen()) return
        session
            .map { (it as? SessionState.SignedIn)?.member?.role == MemberRole.Child }
            .distinctUntilChanged()
            .flatMapLatest { child -> if (child) childShares else flowOf(false) }
            .firstOrNull { it } ?: return
        if (dueSteps(phone.read()).isNotEmpty()) navigator.push(LocationSetupRoute())
        phone.recordStepsOpenedOnFirstOpen()
    }
}

/** Runs [StepsOnFirstOpen] while the signed-in shell shows; the shell draws it. */
@Composable
fun StepsOnFirstOpenSlot(
    navigator: ShellNavigator,
    steps: StepsOnFirstOpen = koinInject(),
) {
    LaunchedEffect(navigator) { steps.run(navigator) }
}
