package com.nothomealone.location.sharing

import kotlin.time.Instant

/**
 * What happens once the server accepts a change from Your location that leaves the member's sharing not on: a pause, a
 * stop, or nobody left to see them. The phone stops sending at once, rather than at its next upload's answer, and a
 * pause, until [switchedOff]'s `pausedUntil`, starts it again when it ends (docs/location/android.md#the-location-service).
 */
fun interface SharingSwitchedOff {
    /** [pausedUntil] is the end of a pause; null when sharing is off. */
    suspend fun switchedOff(pausedUntil: Instant?)
}
