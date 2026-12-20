package com.nothomealone.location.ui.history

import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.map.LatLng
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/*
 * A day's path as the history's timeline tells it (design 1.4), as the web's history-timeline.ts reads it. The
 * server gives positions only; the stops and gaps are read from them, simply:
 *
 * - A stop: positions that stay within STOP_RADIUS_METERS of the first of them for STOP_MIN or longer, as the
 *   phone itself counts a stop before it goes still (docs/location/decisions/0003-android-collection.md).
 *   "Stopped" at its first position, "Moving again" at the first one outside it.
 * - A gap: two positions further apart in time than GAP_MIN. A still phone still sends every 15 minutes, so a
 *   longer silence is a time the member didn't share with the viewer, or a phone that was off. A gap also ends
 *   a stop.
 */

/** What happened at a moment of the day's path. */
enum class TimelineMoment { Newest, First, Stopped, MovingAgain }

/** One line of the timeline: a time and what happened then, or a time the member didn't share. */
sealed interface TimelineEntry {
    data class At(
        val moment: TimelineMoment,
        val at: Instant,
    ) : TimelineEntry

    /** "Not shared with you 07:10 to 07:41". */
    data class Gap(
        val from: Instant,
        val to: Instant,
    ) : TimelineEntry
}

/** The phone's own still radius. */
private const val STOP_RADIUS_METERS = 100.0

/** How long the phone waits within that radius before it counts as still. */
private val STOP_MIN = 5.minutes

/** Three missed fixes of still mode, which takes one every 15 minutes. */
private val GAP_MIN = 45.minutes

private const val EARTH_RADIUS_METERS = 6_371_000.0

/**
 * The timeline of a day's [points], given oldest first as the server answers them: newest first. One position
 * carries one line at most: the newest and the first win over a stop.
 */
fun timelineOf(points: List<PathPoint>): List<TimelineEntry> {
    val moments = mutableMapOf<Int, TimelineMoment>()
    val gapsAfter = mutableMapOf<Int, TimelineEntry.Gap>()
    var runStart = 0
    for (index in 1..points.size) {
        val previous = points[index - 1]
        val start = points[runStart]
        val point = points.getOrNull(index)
        val gap = point != null && point.recordedAt - previous.recordedAt > GAP_MIN
        val left = point == null || gap || distanceMeters(start.position, point.position) > STOP_RADIUS_METERS
        if (!left) continue
        if (previous.recordedAt - start.recordedAt >= STOP_MIN) {
            moments[runStart] = TimelineMoment.Stopped
            if (point != null && !gap) moments[index] = TimelineMoment.MovingAgain
        }
        if (point != null && gap) gapsAfter[index - 1] = TimelineEntry.Gap(from = previous.recordedAt, to = point.recordedAt)
        runStart = index
    }
    if (points.isNotEmpty()) {
        moments[0] = TimelineMoment.First
        moments[points.lastIndex] = TimelineMoment.Newest
    }
    return points
        .flatMapIndexed { index, point ->
            listOfNotNull(moments[index]?.let { TimelineEntry.At(it, point.recordedAt) }, gapsAfter[index])
        }.reversed()
}

/** The distance between two points along the Earth's surface, in metres. */
private fun distanceMeters(
    a: LatLng,
    b: LatLng,
): Double {
    val radians = PI / 180
    val dLat = (b.latitude - a.latitude) * radians
    val dLng = (b.longitude - a.longitude) * radians
    val h = sin(dLat / 2).squared() + cos(a.latitude * radians) * cos(b.latitude * radians) * sin(dLng / 2).squared()
    return 2 * EARTH_RADIUS_METERS * asin(min(1.0, sqrt(h)))
}

private fun Double.squared(): Double = this * this
