package com.nothomealone

import androidx.compose.ui.window.ComposeUIViewController
import com.nothomealone.di.initKoin
import com.nothomealone.notifications.push.startPush
import com.nothomealone.platform.iosAppInfo
import platform.UIKit.UIViewController
import kotlin.experimental.ExperimentalNativeApi

/** Starts what the app's screens need; iosApp calls it once, before [mainViewController]. */
fun startApp() {
    initKoin(iosAppInfo()).koin.startPush()
}

/** The app's one screen, which iosApp's window shows. */
@OptIn(ExperimentalNativeApi::class)
fun mainViewController(): UIViewController = ComposeUIViewController { App(debugTools = Platform.isDebugBinary) }
