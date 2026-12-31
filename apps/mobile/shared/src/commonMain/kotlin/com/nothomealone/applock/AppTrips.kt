package com.nothomealone.applock

/**
 * A screen of the system or of another app that the app opened for an answer, such as the camera or a file picker.
 * The app lock gives the one time away it covers at least a minute (docs/mobile-app/decisions/0043). Main thread only.
 */
class AppTrips {
    var underway: Boolean = false
        private set

    fun start() {
        underway = true
    }

    fun end() {
        underway = false
    }

    /** Runs [ask], which waits for the answer of a screen it opens, as a trip. */
    suspend fun <T> during(ask: suspend () -> T): T {
        start()
        return try {
            ask()
        } finally {
            end()
        }
    }
}
