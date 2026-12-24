package com.nothomealone.location.ui.map

import com.nothomealone.location.data.MemberOnMap
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** Where "locate now" for a member stands, as their screen and marker show it (design 1.3). */
enum class LocateStep {
    /** Asked: "Locating…", the marker pulsing. */
    Locating,

    /** No newer position within [LOCATE_ANSWER_WAIT]: "No answer yet", and "Locate again". */
    NoAnswer,

    /** 409: the member has no phone the server can push to. */
    NoPhone,

    /** 429: asked for this member within the last minute. */
    TooSoon,

    /** Any other failure, offline included. */
    Failed,
}

/** "Locate now" asked for a member whose newest position was recorded at [shownAt], null if they had none. */
data class MemberLocate(
    val step: LocateStep,
    val shownAt: Instant?,
) {
    /** Whether [onMap] has a position newer than the one shown when asked, which answers it, whatever the step. */
    fun answeredBy(onMap: MemberOnMap?): Boolean {
        val newest = onMap?.latest?.recordedAt ?: return false
        return shownAt == null || newest > shownAt
    }
}

/**
 * How long the map waits for a newer position before "No answer yet": 60 seconds, as
 * docs/location/decisions/0007-live-position-and-locate-now.md says.
 */
val LOCATE_ANSWER_WAIT = 60.seconds
