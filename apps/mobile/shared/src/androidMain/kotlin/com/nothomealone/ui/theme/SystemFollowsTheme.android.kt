package com.nothomealone.ui.theme

import android.os.Build
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

/** How many screens that are black in either theme show now; over them the status bar's icons are white. */
internal val blackScreensShown = mutableIntStateOf(0)

@Composable
internal actual fun SystemFollowsTheme(mode: ThemeMode) {
    val window = LocalActivity.current?.window ?: return
    val view = LocalView.current
    val dark = mode.isDark(isSystemInDarkTheme())
    val whiteStatusBarIcons = dark || blackScreensShown.intValue > 0
    // enableEdgeToEdge goes back to the phone's theme at each change of the configuration, such as turning the phone.
    LaunchedEffect(window, view, LocalConfiguration.current, dark, whiteStatusBarIcons) {
        with(WindowCompat.getInsetsController(window, view)) {
            isAppearanceLightStatusBars = !whiteStatusBarIcons
            // Before Android 10 the bar has a backdrop in the phone's theme, which its icons must stand out from.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) isAppearanceLightNavigationBars = !dark
        }
    }
}
