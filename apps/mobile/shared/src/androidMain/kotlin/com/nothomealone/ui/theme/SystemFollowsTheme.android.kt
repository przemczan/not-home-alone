package com.nothomealone.ui.theme

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

@Composable
internal actual fun SystemFollowsTheme(mode: ThemeMode) {
    val window = LocalActivity.current?.window ?: return
    val view = LocalView.current
    val dark = mode.isDark(isSystemInDarkTheme())
    LaunchedEffect(window, view, dark) {
        with(WindowCompat.getInsetsController(window, view)) {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }
}
