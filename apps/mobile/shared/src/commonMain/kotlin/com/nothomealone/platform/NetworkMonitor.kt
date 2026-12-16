package com.nothomealone.platform

import kotlinx.coroutines.flow.StateFlow

/**
 * The phone's connection (docs/mobile-app/decisions/0017): the offline banner shows while there is none,
 * and the live-updates socket reconnects when it comes back or changes.
 */
interface NetworkMonitor {
    /** The default network, as an id that changes when the phone moves to another one; null while offline. */
    val network: StateFlow<String?>
}

val NetworkMonitor.isOnline: Boolean get() = network.value != null
