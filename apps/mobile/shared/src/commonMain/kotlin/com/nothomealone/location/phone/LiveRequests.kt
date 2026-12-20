package com.nothomealone.location.phone

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * "Locate now" on this phone (docs/location/decisions/0007-live-position-and-locate-now.md): the push with
 * `action: "locate"` calls [locateNow], and the location service goes live. It keeps when it was last asked,
 * so a service the push starts goes live too, though it starts after the call; one asked longer ago than
 * [LocationTuning.liveFor] has passed.
 */
class LiveRequests(
    private val clock: Clock,
) {
    private val lastAsked = MutableStateFlow<Instant?>(null)

    /** When "locate now" was last asked; null if never since the app started. */
    val askedAt: StateFlow<Instant?> = lastAsked.asStateFlow()

    fun locateNow() {
        lastAsked.value = clock.now()
    }
}
