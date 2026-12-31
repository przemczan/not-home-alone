package com.nothomealone

import androidx.compose.ui.uikit.OnFocusBehavior
import androidx.compose.ui.window.ComposeUIViewController
import com.nothomealone.applock.AppLockWindow
import com.nothomealone.di.initKoin
import com.nothomealone.location.phone.SharingAfterWakeUps
import com.nothomealone.notifications.push.startPush
import com.nothomealone.platform.AppViewController
import com.nothomealone.platform.iosAppInfo
import platform.UIKit.UIViewController
import kotlin.experimental.ExperimentalNativeApi

/**
 * Starts what the app needs; iosApp calls it once, before [mainViewController], which may never follow: iOS also starts
 * the app without showing it, to share the phone's location.
 */
fun startApp() {
    val koin = initKoin(iosAppInfo()).koin
    koin.startPush()
    koin.get<AppLockWindow>().follow()
    koin.get<SharingAfterWakeUps>().follow()
}

/** The root of the app's window, with every screen; iosApp shows it. */
@OptIn(ExperimentalNativeApi::class)
fun mainViewController(): UIViewController =
    AppViewController(
        ComposeUIViewController(
            // The dock and the screens make room for the keyboard themselves; Compose would move the whole view as well.
            configure = { onFocusBehavior = OnFocusBehavior.DoNothing },
        ) { App(debugTools = Platform.isDebugBinary, lockHasOwnWindow = true) },
    )
