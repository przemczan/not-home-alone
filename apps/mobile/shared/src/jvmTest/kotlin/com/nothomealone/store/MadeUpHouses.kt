package com.nothomealone.store

import androidx.compose.ui.geometry.Offset
import com.nothomealone.store.MadeUpTown.House
import com.nothomealone.store.MadeUpTown.StreetKind
import kotlin.math.hypot
import kotlin.random.Random

/** Builds houses on both sides of [town]'s streets, the same ones each time, where nothing else stands. */
internal class MadeUpHouses(
    private val town: MadeUpTown,
) {
    private val random = Random(SEED)
    private val taken = mutableListOf<Plot>()

    private class Plot(
        val centre: Offset,
        val radius: Float,
    )

    fun build(): List<House> =
        town.streets.filter { it.kind != StreetKind.Path }.flatMap { street ->
            street.points.zipWithNext().flatMap { (from, to) ->
                listOf(-1, 1).flatMap { side -> along(from, to, side) }
            }
        }

    private fun along(
        from: Offset,
        to: Offset,
        side: Int,
    ): List<House> {
        val length = (to - from).getDistance()
        val ahead = (to - from) / length
        val aside = Offset(-ahead.y, ahead.x) * side.toFloat()
        val houses = mutableListOf<House>()
        var at = FIRST_HOUSE
        while (at < length - FIRST_HOUSE) {
            val width = random.between(11f, 24f)
            val depth = random.between(10f, 15f)
            val setBack = random.between(9f, 12f)
            val centre = from + ahead * (at + width / 2) + aside * (setBack + depth / 2)
            val plot = Plot(centre, hypot(width, depth) / 2)
            if (isFree(plot, setBack + depth / 2)) {
                taken += plot
                val along = ahead * (width / 2)
                val across = aside * (depth / 2)
                houses += House(listOf(centre - along - across, centre + along - across, centre + along + across, centre - along + across))
            }
            at += width + random.between(3f, 12f)
        }
        return houses
    }

    private fun isFree(
        plot: Plot,
        fromStreet: Float,
    ): Boolean =
        taken.none { (it.centre - plot.centre).getDistance() < (it.radius + plot.radius) * CLOSEST } &&
            town.streets.none { it.points.distanceTo(plot.centre) < fromStreet - ROUNDING } &&
            town.river.distanceTo(plot.centre) > MadeUpTown.RIVER_WIDTH / 2 + plot.radius &&
            (listOf(town.park, town.schoolGrounds, town.square) + town.bigBuildings).none {
                plot.centre isIn it || (it + it.first()).distanceTo(plot.centre) < plot.radius
            }

    private fun Random.between(
        least: Float,
        most: Float,
    ) = least + nextFloat() * (most - least)

    private companion object {
        const val SEED = 7
        const val FIRST_HOUSE = 12f
        const val CLOSEST = 0.85f
        const val ROUNDING = 0.5f
    }
}

/** How far [spot] is from the nearest part of this line. */
private fun List<Offset>.distanceTo(spot: Offset): Float =
    zipWithNext().minOf { (from, to) ->
        val way = to - from
        val share = (((spot - from).x * way.x + (spot - from).y * way.y) / way.getDistanceSquared()).coerceIn(0f, 1f)
        (spot - (from + way * share)).getDistance()
    }

/** Whether this spot is inside the shape with these [corners]. */
private infix fun Offset.isIn(corners: List<Offset>): Boolean =
    (corners + corners.first()).zipWithNext().count { (a, b) ->
        (a.y > y) != (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x
    } % 2 == 1
