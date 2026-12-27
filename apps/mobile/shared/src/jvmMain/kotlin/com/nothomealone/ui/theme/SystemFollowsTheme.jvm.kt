package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable

/** The JVM target only runs tests (docs/mobile-app/decisions/0010), with no system around the app. */
@Composable
internal actual fun SystemFollowsTheme(mode: ThemeMode) = Unit
