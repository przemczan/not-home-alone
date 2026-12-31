package com.nothomealone.applock

import androidx.compose.runtime.Composable

/** The iPhone app has no app lock yet, so nothing covers its windows. */
@Composable
internal actual fun HideWindowUnderAppLock() = Unit
