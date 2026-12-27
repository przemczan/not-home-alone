package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable

/**
 * Has what the system draws around the app follow the app's own theme, which can differ from the phone's: the status
 * bar's icons, and on iOS the keyboard and the system's sheets too.
 */
@Composable
internal expect fun SystemFollowsTheme(mode: ThemeMode)
