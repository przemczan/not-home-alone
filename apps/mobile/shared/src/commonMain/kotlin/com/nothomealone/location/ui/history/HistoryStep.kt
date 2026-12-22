package com.nothomealone.location.ui.history

import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.Place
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
 * A day's path as the steps of the history. The server gives positions only; the steps are read from them, simply:
 *
 * - A stay: positions within STOP_RADIUS_METERS of the first of them, or at the same family place, for STOP_MIN or
 *   longer, as the phone itself counts a stop before it goes still
 *   (docs/location/decisions/0003-android-collection.md).
 * - On the way: what is between two stays, or before the first and after the last.
 * - A gap: two positions further apart in time than GAP_MIN. A still phone still sends every 15 minutes, so a
 *   longer silence is a time the member didn't share with the viewer, or a phone that was off. A gap also ends
 *   a stay. Positions between two gaps that never leave the radius are a stay, however short.
 */

/** One step of a day, between two of its positions. */
sealed interface HistoryStep {
    val from: Instant
    val to: Instant

    /** At [place], or at a spot that is none of the family's places; a single position when it ends as it starts. */
    data class Stay(
        override val from: Instant,
        override val to: Instant,
        val place: Place?,
    ) : HistoryStep

    data class OnTheWay(
        override val from: Instant,
        override val to: Instant,
    ) : HistoryStep

    /** No positions, as the member didn't share or their phone was off. */
    data class Gap(
        override val from: Instant,
        override val to: Instant,
    ) : HistoryStep
}

/** The phone's own still radius. */
private const val STOP_RADIUS_METERS = 100.0

/** How long the phone waits within that radius before it counts as still. */
private val STOP_MIN = 5.minutes

/** Three missed fixes of still mode, which takes one every 15 minutes. */
private val GAP_MIN = 45.minutes

private const val EARTH_RADIUS_METERS = 6_371_000.0

/** The steps of a day's [points], given oldest first as the server answers them, among the family's [places]: newest first. */
fun stepsOf(
    points: List<PathPoint>,
    places: List<Place>,
): List<HistoryStep> {
    val steps = mutableListOf<HistoryStep>()
    points.splitWhere { previous, point -> point.recordedAt - previous.recordedAt > GAP_MIN }.forEach { together ->
        steps.lastOrNull()?.let { steps += HistoryStep.Gap(it.to, together.first().recordedAt) }
        steps += stepsWithoutGap(together, places)
    }
    return steps.reversed()
}

private fun stepsWithoutGap(
    points: List<PathPoint>,
    places: List<Place>,
): List<HistoryStep> {
    val runs = points.runs(places)
    val stays = if (runs.size == 1) runs else runs.filter { it.last().recordedAt - it.first().recordedAt >= STOP_MIN }
    val steps = mutableListOf<HistoryStep>()
    var leftAt = points.first().recordedAt
    stays.forEach { stay ->
        val from = stay.first().recordedAt
        if (from > leftAt) steps += HistoryStep.OnTheWay(leftAt, from)
        leftAt = stay.last().recordedAt
        steps += HistoryStep.Stay(from, leftAt, placeAt(stay.first().position, places) ?: placeAt(stay.middle(), places))
    }
    val end = points.last().recordedAt
    if (end > leftAt) steps += HistoryStep.OnTheWay(leftAt, end)
    return steps
}

/** The points in runs that each stay near their first, or at its place. */
private fun List<PathPoint>.runs(places: List<Place>): List<List<PathPoint>> {
    var start = first().position
    var place = placeAt(start, places)
    return splitWhere { _, point ->
        val at = point.position
        val left = distanceMeters(start, at) > STOP_RADIUS_METERS && place?.holds(at) != true
        if (left) {
            start = at
            place = placeAt(at, places)
        }
        left
    }
}

/** The list cut before each element that [cut] says starts anew, given the one before it. */
private fun <T> List<T>.splitWhere(cut: (previous: T, element: T) -> Boolean): List<List<T>> {
    val parts = mutableListOf<List<T>>()
    if (isEmpty()) return parts
    var start = 0
    for (index in 1..size) {
        if (index < size && !cut(this[index - 1], this[index])) continue
        parts += subList(start, index)
        start = index
    }
    return parts
}

/** The family's place [position] is in, the nearest where they overlap. */
private fun placeAt(
    position: LatLng,
    places: List<Place>,
): Place? = places.filter { it.holds(position) }.minByOrNull { distanceMeters(it.centre, position) }

private fun Place.holds(position: LatLng): Boolean = distanceMeters(centre, position) <= radiusMeters

private fun List<PathPoint>.middle(): LatLng = LatLng(map { it.position.latitude }.average(), map { it.position.longitude }.average())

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
