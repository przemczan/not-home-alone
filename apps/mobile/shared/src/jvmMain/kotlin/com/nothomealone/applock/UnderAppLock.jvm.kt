package com.nothomealone.applock

import androidx.compose.runtime.Composable

/** Only the tests run on the desktop JVM, which has no app lock. */
@Composable
internal actual fun HideWindowUnderAppLock() = Unit
