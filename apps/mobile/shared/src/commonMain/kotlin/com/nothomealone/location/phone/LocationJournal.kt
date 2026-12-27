package com.nothomealone.location.phone

import kotlin.time.Instant

/** Something the location service did, for its log and for measuring a mode's battery use and fixes. */
sealed interface JournalEvent {
    val at: Instant

    /** The service started or stopped; [reason] says why it stopped. */
    data class ServiceStarted(
        override val at: Instant,
    ) : JournalEvent

    data class ServiceStopped(
        override val at: Instant,
        val reason: String,
    ) : JournalEvent

    data class ModeChanged(
        override val at: Instant,
        val mode: LocationMode,
    ) : JournalEvent

    /** The source woke the service with [fixes]; [batteryPercent] as read with them. */
    data class FixesDelivered(
        override val at: Instant,
        val mode: LocationMode,
        val fixes: List<LocationFix>,
        val batteryPercent: Int?,
    ) : JournalEvent

    /** A request of [count] positions; [outcome] as the answer said, such as `stored`, `retry` or `dropped 422`. */
    data class Uploaded(
        override val at: Instant,
        val mode: LocationMode,
        val count: Int,
        val outcome: String,
    ) : JournalEvent {
        companion object {
            /** The outcome of a request the server answered 2xx, which the measuring summary counts as sent. */
            const val STORED = "stored"
        }
    }

    /** Positions the server refused on their own, named in the answer and otherwise lost. */
    data class Refused(
        override val at: Instant,
        val reasons: Map<String, String>,
    ) : JournalEvent

    /** Positions dropped unsent: the queue past its cap, or a batch the server answered 422. */
    data class Dropped(
        override val at: Instant,
        val count: Int,
        val reason: String,
    ) : JournalEvent

    data class PhoneStateSent(
        override val at: Instant,
        val state: PhoneLocationState,
    ) : JournalEvent

    /** A step of "locate now" on this phone, such as which path a push took ([LocateNow]). */
    data class Locate(
        override val at: Instant,
        val step: String,
    ) : JournalEvent
}

/**
 * Where the location service logs what it does: the platform's log in every build, and the measuring
 * log in a debug build (docs/location/measuring.md).
 */
fun interface LocationJournal {
    fun record(event: JournalEvent)

    companion object {
        val None = LocationJournal { }
    }
}

/** The event as the platform's log tells it: fixes by their count and accuracy, never by where they are. */
internal fun JournalEvent.logLine(): String =
    when (this) {
        is JournalEvent.Refused -> {
            "${reasons.size} positions refused: ${reasons.values.toSet()}"
        }

        is JournalEvent.Dropped -> {
            "$count positions dropped: $reason"
        }

        is JournalEvent.ServiceStopped -> {
            "service stopped: $reason"
        }

        is JournalEvent.ServiceStarted -> {
            "service started"
        }

        is JournalEvent.ModeChanged -> {
            "mode ${mode.wire}"
        }

        is JournalEvent.FixesDelivered -> {
            "${fixes.size} fixes in ${mode.wire} mode, accuracy " +
                "${fixes.minOf { it.accuracyM }.toInt()}–${fixes.maxOf { it.accuracyM }.toInt()} m, " +
                "battery ${batteryPercent ?: "unknown"}"
        }

        is JournalEvent.Uploaded -> {
            "$count positions sent in ${mode.wire} mode: $outcome"
        }

        is JournalEvent.PhoneStateSent -> {
            "phone state ${state.wire}"
        }

        is JournalEvent.Locate -> {
            "locate now: $step"
        }
    }
