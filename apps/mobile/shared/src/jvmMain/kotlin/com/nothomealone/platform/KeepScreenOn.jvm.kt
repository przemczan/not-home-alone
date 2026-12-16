package com.nothomealone.platform

import androidx.compose.runtime.Composable

// The desktop JVM runs the tests only; it has no screen to keep on.
@Composable
internal actual fun KeepScreenOn() = Unit
