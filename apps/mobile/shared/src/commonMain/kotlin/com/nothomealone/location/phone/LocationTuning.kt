package com.nothomealone.location.phone

import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

/** The mode a fix was taken in, as `POST /api/v1/location/positions` names it (docs/location/android.md#modes). */
enum class LocationMode(
    val wire: String,
) {
    Still("still"),
    Moving("moving"),
    Live("live"),
}

/**
 * Every value the phone's sharing can be tuned by, in one place: the starting values of
 * docs/location/android.md (modes and the offline queue) and decisions 0003 and 0004, which measuring on
 * real phones may change without a new ADR (docs/location/measuring.md).
 */
object LocationTuning {
    // Modes (docs/location/android.md#modes).

    /** Balanced, every 15 minutes, delivered up to 60 minutes late. */
    val still =
        ModeRequest(
            accuracy = LocationAccuracy.Balanced,
            interval = 15.minutes,
            minDistanceM = 0.0,
            maxDelay = 60.minutes,
        )

    /** High, every 60 seconds, at least 50 m apart, at once. */
    val moving =
        ModeRequest(
            accuracy = LocationAccuracy.High,
            interval = 60.seconds,
            minDistanceM = 50.0,
            maxDelay = Duration.ZERO,
        )

    /** High, every 10 seconds, at once. */
    val live =
        ModeRequest(
            accuracy = LocationAccuracy.High,
            interval = 10.seconds,
            minDistanceM = 0.0,
            maxDelay = Duration.ZERO,
        )

    /** Your own dot on the open map (design 1.5): High, every 5 seconds, at once. Read on the phone only, never sent. */
    val ownDot =
        ModeRequest(
            accuracy = LocationAccuracy.High,
            interval = 5.seconds,
            minDistanceM = 0.0,
            maxDelay = Duration.ZERO,
        )

    fun requestFor(mode: LocationMode): ModeRequest =
        when (mode) {
            LocationMode.Still -> still
            LocationMode.Moving -> moving
            LocationMode.Live -> live
        }

    /** Moving mode ends once every position stays within this many metres… */
    const val STILL_RADIUS_M = 100.0

    /** …for this long. */
    val stillAfter = 5.minutes

    /** Live mode ends this long after the last "locate now" or the last answer saying `watched`. */
    val liveFor = 5.minutes

    /** How long a fresh fix may take: still mode's timer on a source without batching. */
    val freshFixTimeout = 60.seconds

    // iOS only (docs/mobile-app/decisions/0038).

    /** A resting phone that gets this many metres away has started to move. */
    const val RESTING_RADIUS_M = 150.0

    /** A fix this many times surer than the last one kept doesn't wait for the interval. */
    const val MUCH_SURER = 3

    /** A fix older than this as it is delivered is one the phone kept from before. */
    val staleAfter = 60.seconds

    // The offline queue (docs/location/android.md#the-offline-queue).

    /** Past this many positions, the oldest are dropped. */
    const val QUEUE_CAP = 10_000

    /** At most this many positions a request, oldest first. */
    const val BATCH_SIZE = 100

    /** Moving mode sends this often; live mode at each fix, still mode at each batch delivered. */
    val movingSendInterval = 2.minutes

    /** A failed send backs off from this, doubling… */
    val retryFirst = 15.seconds

    /** …up to this, with jitter. */
    val retryMax = 5.minutes
}
