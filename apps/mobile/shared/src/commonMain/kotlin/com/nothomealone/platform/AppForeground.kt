package com.nothomealone.platform

import kotlinx.coroutines.flow.StateFlow

/**
 * Whether the app is in the foreground: one of its screens is started. The live-updates socket is open only
 * then (docs/mobile-app/decisions/0005).
 */
interface AppForeground {
    val inForeground: StateFlow<Boolean>
}
