package com.nothomealone.location.phone

import android.util.Log

/**
 * The location service's log in every build, under the tag `NHA-Location`: positions lost and the service
 * stopping at INFO and WARN, so they show in a bug report; the rest at DEBUG. Fixes are logged by count
 * and accuracy, never by where they are. The measuring build replaces it (docs/location/measuring.md).
 */
object LogcatLocationJournal : LocationJournal {
    override fun record(event: JournalEvent) {
        when (event) {
            is JournalEvent.Refused -> {
                Log.w(LOCATION_LOG_TAG, "${event.reasons.size} positions refused: ${event.reasons.values.toSet()}")
            }

            is JournalEvent.Dropped -> {
                Log.w(LOCATION_LOG_TAG, "${event.count} positions dropped: ${event.reason}")
            }

            is JournalEvent.ServiceStopped -> {
                Log.i(LOCATION_LOG_TAG, "service stopped: ${event.reason}")
            }

            is JournalEvent.ServiceStarted -> {
                Log.d(LOCATION_LOG_TAG, "service started")
            }

            is JournalEvent.ModeChanged -> {
                Log.d(LOCATION_LOG_TAG, "mode ${event.mode.wire}")
            }

            is JournalEvent.FixesDelivered -> {
                Log.d(
                    LOCATION_LOG_TAG,
                    "${event.fixes.size} fixes in ${event.mode.wire} mode, accuracy " +
                        "${event.fixes.minOf { it.accuracyM }.toInt()}–${event.fixes.maxOf { it.accuracyM }.toInt()} m, " +
                        "battery ${event.batteryPercent ?: "unknown"}",
                )
            }

            is JournalEvent.Uploaded -> {
                Log.d(LOCATION_LOG_TAG, "${event.count} positions sent in ${event.mode.wire} mode: ${event.outcome}")
            }

            is JournalEvent.PhoneStateSent -> {
                Log.d(LOCATION_LOG_TAG, "phone state ${event.state.wire}")
            }

            // At INFO, so a real phone's test of "locate now" reads which path each push took (docs/location/measuring.md).
            is JournalEvent.Locate -> {
                Log.i(LOCATION_LOG_TAG, "locate now: ${event.step}")
            }
        }
    }
}

/** The tag of everything the phone's location sharing logs. */
internal const val LOCATION_LOG_TAG = "NHA-Location"
