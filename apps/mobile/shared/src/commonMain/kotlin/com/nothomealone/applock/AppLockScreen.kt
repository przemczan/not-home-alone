package com.nothomealone.applock

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventDispatcher
import androidx.navigationevent.NavigationEventHandler
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.LocalNavigationEventDispatcherOwner
import com.nothomealone.auth.AuthRepository
import com.nothomealone.di.AppScope
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_app_lock_failed_text
import com.nothomealone.resources.mobile_app_lock_failed_title
import com.nothomealone.resources.mobile_app_lock_locked_status
import com.nothomealone.resources.mobile_app_lock_locked_text
import com.nothomealone.resources.mobile_app_lock_locked_title
import com.nothomealone.resources.mobile_app_lock_locked_unlock
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_open_settings
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_text_locked
import com.nothomealone.resources.mobile_app_lock_no_screen_lock_title
import com.nothomealone.resources.mobile_app_lock_prompt_open
import com.nothomealone.resources.mobile_app_lock_title
import com.nothomealone.shell.signout.SignOutPrompt
import com.nothomealone.shell.signout.signOutPanel
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The lock screen, bound to the [appLock] and the session. It opens the system's prompt by itself when that is due. */
@Composable
internal fun AppLockScreen(
    appLock: AppLock,
    state: AppLockState,
    onHideApp: () -> Unit,
    authRepository: AuthRepository = koinInject(),
    appScope: AppScope = koinInject(),
) {
    val promptTitle =
        stringResource(if (appLock.promptMayNameApp) Res.string.mobile_app_lock_prompt_open else Res.string.mobile_app_lock_locked_title)
    // In the app's scope: this screen goes as soon as the session ends, before signing out is done.
    val signOut = remember(authRepository, appScope) { SignOutPrompt(authRepository, appScope) }
    val question by signOut.question.collectAsStateWithLifecycle()
    LifecycleResumeEffect(state.promptDue, promptTitle) {
        // Empty until the text is read; the prompt can't open without a title.
        if (state.promptDue && promptTitle.isNotEmpty()) appLock.askToUnlock(promptTitle)
        onPauseOrDispose {}
    }
    AppLockContent(
        state = state,
        onUnlock = { appLock.askToUnlock(promptTitle) },
        onOpenSettings = appLock.openScreenLockSettings,
        onSignOut = signOut::ask,
        onHideApp = onHideApp,
        question = question?.let { signOutPanel(it, onConfirm = signOut::confirm, onCancel = signOut::cancel) },
    )
}

/**
 * The lock screen as drawn. It names neither the member nor what waits behind it. With no screen lock on the phone its
 * button calls [onOpenSettings], or is greyed where no app may open them.
 */
@Composable
internal fun AppLockContent(
    state: AppLockState,
    onUnlock: () -> Unit,
    onOpenSettings: (() -> Unit)?,
    onSignOut: () -> Unit,
    onHideApp: () -> Unit,
    question: DockPanel? = null,
) {
    BackBeforeTheScreensUnder(question?.onClose ?: onHideApp)
    val (title, text) =
        when {
            !state.hasScreenLock -> Res.string.mobile_app_lock_no_screen_lock_title to Res.string.mobile_app_lock_no_screen_lock_text_locked
            state.lastTryFailed -> Res.string.mobile_app_lock_failed_title to Res.string.mobile_app_lock_failed_text
            else -> Res.string.mobile_app_lock_locked_title to Res.string.mobile_app_lock_locked_text
        }
    val opensSettings = !state.hasScreenLock && onOpenSettings != null
    ScreenLayout(
        title = stringResource(Res.string.mobile_app_lock_title),
        status = ScreenStatus(stringResource(Res.string.mobile_app_lock_locked_status)),
        dock = { dock ->
            Dock(
                state = dock,
                panel = question,
                row = {
                    DockButtonRow(
                        text =
                            stringResource(
                                if (opensSettings) {
                                    Res.string.mobile_app_lock_no_screen_lock_open_settings
                                } else {
                                    Res.string.mobile_app_lock_locked_unlock
                                },
                            ),
                        icon = Res.drawable.ic_external_link.takeIf { opensSettings },
                        onClick = if (opensSettings) onOpenSettings else onUnlock,
                        enabled = state.hasScreenLock || opensSettings,
                        choices = listOf(DockChoice(stringResource(Res.string.common_sign_out), onSignOut)),
                        hasCross = false,
                    )
                },
            )
        },
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
            EmptyMessage(
                icon = Res.drawable.ic_lock,
                title = stringResource(title),
                text = stringResource(text),
                // A failure changes the words, which are then read out.
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}

/**
 * Takes every Back for [onBack], before the screens under the lock, whose own handlers stay. Turning those off by giving
 * the screens another dispatcher would also reach their dialogs, which must listen to their own window's.
 */
@Composable
private fun BackBeforeTheScreensUnder(onBack: () -> Unit) {
    val dispatcher = LocalNavigationEventDispatcherOwner.current?.navigationEventDispatcher ?: return
    val latestOnBack by rememberUpdatedState(onBack)
    DisposableEffect(dispatcher) {
        val handler =
            object : NavigationEventHandler<NavigationEventInfo>(NavigationEventInfo.None, isBackEnabled = true) {
                override fun onBackCompleted() = latestOnBack()
            }
        dispatcher.addHandler(handler, NavigationEventDispatcher.PRIORITY_OVERLAY)
        onDispose { handler.remove() }
    }
}
