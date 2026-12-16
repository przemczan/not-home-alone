package com.nothomealone.live

import kotlin.random.Random
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * The waits between reconnects of the live-updates socket: exponential with equal jitter, so the phones of
 * a family don't all reconnect together after a server restart. Each step doubles from [firstStep] up to
 * [maxStep]; a wait is half its step plus a random part of the other half, so the first is 1 to 2 seconds
 * and the longest 30 to 60. Back to the first once a subscription succeeds.
 */
class ReconnectBackoff(
    private val random: Random = Random.Default,
    private val firstStep: Duration = 2.seconds,
    private val maxStep: Duration = 60.seconds,
) {
    private var attempt = 0

    /** The wait before the next reconnect, longer each time. */
    fun next(): Duration {
        val step = (firstStep * (1 shl attempt)).coerceAtMost(maxStep)
        if (step < maxStep) attempt += 1
        val half = step / 2
        return half + half * random.nextDouble()
    }

    fun reset() {
        attempt = 0
    }
}
