package com.nothomealone.platform

import androidx.compose.runtime.Composable

/** A stand-in that hides nothing, until "iOS look and habits" (docs/mobile-app/decisions/0033). */
@Composable
internal actual fun SecureWindow() = Unit
