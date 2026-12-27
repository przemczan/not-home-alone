package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.platform.currentAppViewController
import platform.UIKit.UIUserInterfaceStyle

@Composable
internal actual fun SystemFollowsTheme(mode: ThemeMode) {
    val app = currentAppViewController()
    LaunchedEffect(app, mode) {
        app?.interfaceStyle =
            when (mode) {
                ThemeMode.Auto -> UIUserInterfaceStyle.UIUserInterfaceStyleUnspecified
                ThemeMode.Light -> UIUserInterfaceStyle.UIUserInterfaceStyleLight
                ThemeMode.Dark -> UIUserInterfaceStyle.UIUserInterfaceStyleDark
            }
    }
}
