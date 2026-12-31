package com.nothomealone.platform

import kotlin.time.Duration

/**
 * The time since the phone started, with sleep counted, so changing the phone's clock can't move it.
 * TimeSource.Monotonic won't do: on Android it stands still while the phone sleeps.
 */
fun interface TimeSinceStart {
    fun now(): Duration
}
