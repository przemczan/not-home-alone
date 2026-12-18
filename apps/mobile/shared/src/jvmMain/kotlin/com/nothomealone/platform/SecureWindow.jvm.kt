package com.nothomealone.platform

import androidx.compose.runtime.Composable

// The desktop JVM runs the tests only; its windows are never captured by a system.
@Composable
internal actual fun SecureWindow() = Unit
