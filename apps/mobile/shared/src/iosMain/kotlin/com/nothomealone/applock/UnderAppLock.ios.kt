package com.nothomealone.applock

import androidx.compose.runtime.Composable

/** Nothing to hide: Compose draws panels inside the app's own window here, and [AppLockWindow] lies over that. */
@Composable
internal actual fun HideWindowUnderAppLock() = Unit
