package com.nothomealone.location.map

import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** How long a map's style, and then its first tiles, may take before the map counts as failed. */
val MAP_LOAD_LIMIT: Duration = 20.seconds

/**
 * Whether a map that is loading failed, as the web decides it (apps/web/src/surfaces/location/maplibre-map.tsx): tiles
 * failed and none was drawn, such as from a provider that refuses the key, or nothing came at all in [MAP_LOAD_LIMIT].
 * A tile missing once others drew leaves the rest of the map as it is.
 */
class MapLoading {
    private var tileFailed = false
    private var idle = false

    /** Something of the map was drawn, so it can't fail any more. */
    var drawn = false
        private set

    fun onTileFailed() {
        tileFailed = true
    }

    /** Nothing more is on its way, and the map [shows] something or not: whether it failed. */
    fun failedAtIdle(shows: Boolean): Boolean {
        idle = true
        drawn = drawn || shows
        return tileFailed && !drawn
    }

    /**
     * [MAP_LOAD_LIMIT] is over, and the map [shows] something or not: whether it failed. One that went idle with nothing
     * to show and nothing failed is a place its tiles don't cover.
     */
    fun failedAtTimeLimit(shows: Boolean): Boolean {
        drawn = drawn || shows
        return !drawn && !idle
    }
}
