package com.nothomealone.applock

import android.app.Dialog
import android.view.View
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.LocalView
import org.koin.compose.koinInject

/** A window whose root view is gone is neither drawn nor touched, and the lock gets the focus; Android's own [Dialog.hide] does the same. */
@Composable
internal actual fun HideWindowUnderAppLock() {
    val view = LocalView.current
    val appLock = LocalAppLockState.current
    val windowsInUse = koinInject<WindowsInUse>()
    LaunchedEffect(view, windowsInUse) { windowsInUse.follow(view.rootView) }
    LaunchedEffect(view, appLock) {
        appLock.whileCovered { covered -> view.rootView.visibility = if (covered) View.GONE else View.VISIBLE }
    }
}

/** Calls [show] with whether the app lock covers the screens, now and at each change. */
internal suspend fun State<AppLockState>.whileCovered(show: (covered: Boolean) -> Unit) = snapshotFlow { value.covers }.collect { show(it) }
