package com.nothomealone.applock

import androidx.compose.foundation.background
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.State
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.input.pointer.PointerInputScope
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.nothomealone.auth.SessionState
import com.nothomealone.ui.theme.NhaTheme
import org.koin.compose.koinInject

/** The app lock as the screens under it see it; off and open where no [AppLockHost] is, as in a preview. */
internal val LocalAppLockState: ProvidableCompositionLocal<State<AppLockState>> =
    staticCompositionLocalOf { mutableStateOf(AppLockState(phase = AppLockPhase.Open)) }

/** Whether the app lock covers the screens, so nothing may open by itself (docs/mobile-app/decisions/0043). */
@Composable
internal fun coveredByAppLock(): Boolean = LocalAppLockState.current.value.covers

/**
 * The app's screens, [content], with the app lock over them (docs/mobile-app/decisions/0043). While it covers them they
 * stay as they were, but aren't drawn, touched, focused or read out, and count as not seen. Back on the lock screen calls
 * [onHideApp]. Where the lock screen [hasOwnWindow], over the system's sheets too, only a plain background is drawn here.
 */
@Composable
internal fun AppLockHost(
    session: SessionState,
    onHideApp: () -> Unit,
    hasOwnWindow: Boolean = false,
    appLock: AppLock = koinInject(),
    content: @Composable () -> Unit,
) {
    LaunchedEffect(appLock) { appLock.start() }
    // Not with the lifecycle: the screens must be covered already as the app leaves.
    val state = appLock.state.collectAsState()
    val lock by state
    Box(modifier = Modifier.fillMaxSize()) {
        CompositionLocalProvider(LocalAppLockState provides state) {
            UnderAppLock(appLock, state, content)
            if (lock.covers) {
                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background).pointerInput(Unit) { takeEveryTouch() }) {
                    if (!hasOwnWindow) LockScreenOfMember(session = session, appLock = appLock, state = lock, onHideApp = onHideApp)
                }
            }
        }
    }
}

/** The lock screen while locked; nothing until the kept session is read, as only a member has a lock to open. */
@Composable
internal fun LockScreenOfMember(
    session: SessionState,
    appLock: AppLock,
    state: AppLockState,
    onHideApp: () -> Unit,
) {
    if (state.phase == AppLockPhase.Locked && session is SessionState.SignedIn) {
        AppLockScreen(appLock = appLock, state = state, onHideApp = onHideApp)
    }
}

@Composable
private fun UnderAppLock(
    appLock: AppLock,
    state: State<AppLockState>,
    content: @Composable () -> Unit,
) {
    val covered = state.value.covers
    val locked = state.value.phase == AppLockPhase.Locked
    val focusManager = LocalFocusManager.current
    // The keyboard of a field underneath goes down.
    LaunchedEffect(locked) { if (locked) focusManager.clearFocus(force = true) }
    CompositionLocalProvider(LocalLifecycleOwner provides rememberUnseenWhileCovered(appLock)) {
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .drawWithContent { if (!state.value.covers) drawContent() }
                    .then(if (covered) Modifier.clearAndSetSemantics {} else Modifier)
                    .focusProperties { onEnter = { if (state.value.covers) cancelFocusChange() } }
                    .focusGroup(),
        ) {
            content()
        }
    }
}

private suspend fun PointerInputScope.takeEveryTouch() =
    awaitPointerEventScope {
        while (true) awaitPointerEvent().changes.forEach { it.consume() }
    }
