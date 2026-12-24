package com.nothomealone.location.phone

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Which mode the location service is in (docs/location/android.md#modes), by the rules alone, so they are
 * tested without a phone. Live sits over the mode below it: Still or Moving, which movement signals and fixes
 * keep changing meanwhile, and which comes back once live ends.
 *
 * - It starts in Moving, so the first positions come quickly; Moving falls back to Still by itself.
 * - Still turns Moving on [MovementSignal.Started].
 * - Moving turns Still on [MovementSignal.Stopped], or once every fix of the last [LocationTuning.stillAfter]
 *   stayed within [LocationTuning.STILL_RADIUS_M] of each other. The source sends a fix in moving mode only
 *   when the phone moved, so the fix before that span counts for it as where the phone stayed; until a fix
 *   reaches that far back the span isn't covered and Moving stays. Without any fix for that long, nothing
 *   says the phone moves, and it falls back to Still too.
 * - [moving] says which of the two it is, under live too, once a signal, a fix or time told: starting in Moving
 *   says nothing of the phone.
 * - [goLive] keeps Live until [LocationTuning.liveFor] after the last call.
 *
 * Time-based changes happen on [check], which the service calls at [nextCheck].
 */
class ModeSwitcher(
    private val clock: Clock,
) {
    private var below = LocationMode.Moving
    private var knowsMovement = false
    private var movingSince: Instant = clock.now()
    private var liveUntil: Instant? = null

    /** The fixes since Moving began that the still rule reads, oldest first, all within the radius of each other. */
    private val recent = ArrayDeque<LocationFix>()

    private val modeState = MutableStateFlow(LocationMode.Moving)
    private val nextCheckState = MutableStateFlow<Instant?>(null)

    val mode: StateFlow<LocationMode> = modeState.asStateFlow()

    /** Whether the phone moves, also while live; null until something told. */
    val moving: Boolean? get() = if (knowsMovement) below == LocationMode.Moving else null

    /** When [check] may change the mode next by time alone; null while only a signal or a fix can. */
    val nextCheck: StateFlow<Instant?> = nextCheckState.asStateFlow()

    init {
        publish()
    }

    fun onSignal(signal: MovementSignal) {
        knowsMovement = true
        when (signal) {
            MovementSignal.Started -> if (below == LocationMode.Still) startMoving()
            MovementSignal.Stopped -> below = LocationMode.Still
        }
        check()
    }

    /** Fixes the source delivered, oldest first. */
    fun onFixes(fixes: List<LocationFix>) {
        if (below == LocationMode.Moving) {
            fixes.sortedBy { it.recordedAt }.forEach(::remember)
        }
        check()
    }

    /**
     * "Locate now", or an answer saying `watched`, [at] that time: live until [LocationTuning.liveFor] after
     * it, unless an earlier call keeps it live longer.
     */
    fun goLive(at: Instant = clock.now()) {
        val until = at + LocationTuning.liveFor
        liveUntil = liveUntil?.coerceAtLeast(until) ?: until
        check()
    }

    /** Ends live mode, or moving mode, when its time has come. */
    fun check() {
        val now = clock.now()
        if (liveUntil?.let { now >= it } == true) liveUntil = null
        if (below == LocationMode.Moving) {
            dropBefore(now - LocationTuning.stillAfter)
            if (stillAt() <= now) {
                below = LocationMode.Still
                knowsMovement = true
            }
        }
        publish()
    }

    private fun startMoving() {
        below = LocationMode.Moving
        movingSince = clock.now()
        recent.clear()
    }

    /** Keeps [fix]; one farther than the radius from any kept says the phone moved, so the span starts again at it. */
    private fun remember(fix: LocationFix) {
        if (recent.any { distanceM(it, fix) > LocationTuning.STILL_RADIUS_M }) {
            recent.clear()
            knowsMovement = true
        }
        recent.addLast(fix)
    }

    /** Forgets the fixes before [start] but the last of them, which says where the phone was at [start]. */
    private fun dropBefore(start: Instant) {
        while (recent.size >= 2 && recent[1].recordedAt <= start) recent.removeFirst()
    }

    /**
     * When Moving turns Still if no fix says otherwise: the span covered from the oldest fix kept, never
     * sooner than the span after Moving began, as a fix the source kept from before may come first.
     */
    private fun stillAt(): Instant {
        val from = recent.firstOrNull()?.recordedAt?.coerceAtLeast(movingSince) ?: movingSince
        return from + LocationTuning.stillAfter
    }

    private fun publish() {
        val live = liveUntil
        modeState.value = if (live != null) LocationMode.Live else below
        nextCheckState.value = listOfNotNull(live, stillAt().takeIf { below == LocationMode.Moving }).minOrNull()
    }
}

/** The great-circle distance between two fixes, in metres. */
internal fun distanceM(
    a: LocationFix,
    b: LocationFix,
): Double {
    val lat1 = a.latitude.toRadians()
    val lat2 = b.latitude.toRadians()
    val dLat = lat2 - lat1
    val dLon = (b.longitude - a.longitude).toRadians()
    val h = sin(dLat / 2).let { it * it } + cos(lat1) * cos(lat2) * sin(dLon / 2).let { it * it }
    return 2 * EARTH_RADIUS_M * asin(sqrt(h.coerceAtMost(1.0)))
}

private fun Double.toRadians(): Double = this * PI / 180

/** The Earth's mean radius. */
private const val EARTH_RADIUS_M = 6_371_000.0
