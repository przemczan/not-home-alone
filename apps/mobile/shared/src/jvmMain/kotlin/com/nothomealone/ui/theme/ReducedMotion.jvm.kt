package com.nothomealone.ui.theme

import androidx.compose.runtime.Composable

// The JVM target only runs tests (docs/mobile-app/decisions/0010); they provide LocalReducedMotion themselves.
@Composable
internal actual fun systemReducedMotion(): Boolean = false
