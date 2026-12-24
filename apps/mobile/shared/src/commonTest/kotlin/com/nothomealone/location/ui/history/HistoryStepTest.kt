package com.nothomealone.location.ui.history

import com.nothomealone.location.LocationStates
import com.nothomealone.location.LocationStates.point
import com.nothomealone.location.map.LatLng
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class HistoryStepTest {
    private fun at(time: String) = Instant.parse("2026-12-19T$time:00Z")

    @Test
    fun aDayReadsNewestFirstWithItsStayAtAPlaceBetweenTheWays() {
        assertEquals(
            listOf(
                HistoryStep.OnTheWay(at("08:35"), at("09:00")),
                HistoryStep.Stay(at("08:05"), at("08:35"), LocationStates.school),
                HistoryStep.OnTheWay(at("07:41"), at("08:05")),
            ),
            stepsOf(LocationStates.olasDay, LocationStates.places),
        )
    }

    @Test
    fun movingAboutInsideAPlaceIsOneStay() {
        val atSchool = LatLng(52.2297, 21.0122)
        // 130 m further on, still within School's 150 m.
        val byTheGate = LatLng(52.2297, 21.0141)
        val points = listOf(point("08:05", atSchool), point("08:20", byTheGate), point("08:35", atSchool))

        assertEquals(listOf(HistoryStep.Stay(at("08:05"), at("08:35"), LocationStates.school)), stepsOf(points, LocationStates.places))
        assertEquals(listOf(HistoryStep.OnTheWay(at("08:05"), at("08:35"))), stepsOf(points, places = emptyList()))
    }

    @Test
    fun aLongSilenceIsAGapAndEndsAStay() {
        val away = LatLng(52.3000, 21.1000)

        val steps = stepsOf(listOf(point("07:10", away), point("07:20", away), point("08:30", away)), LocationStates.places)

        assertEquals(
            listOf(
                HistoryStep.Stay(at("08:30"), at("08:30"), place = null),
                HistoryStep.Gap(from = at("07:20"), to = at("08:30")),
                HistoryStep.Stay(at("07:10"), at("07:20"), place = null),
            ),
            steps,
        )
    }

    @Test
    fun aDayWithNoPositionsHasNoSteps() {
        assertEquals(emptyList(), stepsOf(emptyList(), LocationStates.places))
    }
}
