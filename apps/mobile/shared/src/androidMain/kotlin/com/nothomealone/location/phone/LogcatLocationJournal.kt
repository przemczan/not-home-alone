package com.nothomealone.location.phone

import android.util.Log

/**
 * The location service's log in every build, under the tag `NHA-Location`: positions lost and the service
 * stopping at INFO and WARN, so they show in a bug report; the rest at DEBUG. The measuring build replaces it
 * (docs/location/measuring.md).
 */
object LogcatLocationJournal : LocationJournal {
    override fun record(event: JournalEvent) {
        Log.println(priorityOf(event), LOCATION_LOG_TAG, event.logLine())
    }

    private fun priorityOf(event: JournalEvent): Int =
        when (event) {
            is JournalEvent.Refused, is JournalEvent.Dropped -> Log.WARN

            // Locate at INFO, so a real phone's test of "locate now" reads which path each push took (docs/location/measuring.md).
            is JournalEvent.ServiceStopped, is JournalEvent.Locate -> Log.INFO

            else -> Log.DEBUG
        }
}

/** The tag of everything the phone's location sharing logs. */
internal const val LOCATION_LOG_TAG = "NHA-Location"
