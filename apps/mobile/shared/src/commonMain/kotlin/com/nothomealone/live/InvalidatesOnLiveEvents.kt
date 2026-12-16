package com.nothomealone.live

/**
 * A part of the app that registers with the shell, a module or one of the member's own screens, and keeps
 * its cached queries up to date from live events (docs/mobile-app/decisions/0005).
 */
interface InvalidatesOnLiveEvents {
    /** For each live event type, the QueryCache key prefixes it invalidates. */
    val invalidations: Map<String, Set<String>> get() = emptyMap()
}
