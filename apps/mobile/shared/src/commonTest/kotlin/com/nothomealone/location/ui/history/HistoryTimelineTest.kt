package com.nothomealone.location.ui.history

import com.nothomealone.location.LocationStates
import com.nothomealone.location.LocationStates.point
import com.nothomealone.location.map.LatLng
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class HistoryTimelineTest {
    private fun at(time: String) = Instant.parse("2026-12-19T$time:00Z")

    @Test
    fun aDayReadsNewestFirstWithItsStopAndWhereMovingStartedAgain() {
        assertEquals(
            listOf(
                TimelineEntry.At(TimelineMoment.Newest, at("09:00")),
                TimelineEntry.At(TimelineMoment.MovingAgain, at("08:50")),
                TimelineEntry.At(TimelineMoment.Stopped, at("08:05")),
                TimelineEntry.At(TimelineMoment.First, at("07:41")),
            ),
            timelineOf(LocationStates.olasDay),
        )
    }

    @Test
    fun aLongSilenceIsAGapAndEndsAStop() {
        val school = LatLng(52.2297, 21.0122)

        val timeline = timelineOf(listOf(point("07:10", school), point("07:20", school), point("08:30", school)))

        assertEquals(
            listOf(
                TimelineEntry.At(TimelineMoment.Newest, at("08:30")),
                TimelineEntry.Gap(from = at("07:20"), to = at("08:30")),
                TimelineEntry.At(TimelineMoment.First, at("07:10")),
            ),
            timeline,
        )
    }

    @Test
    fun aDayWithNoPositionsHasNoTimeline() {
        assertEquals(emptyList(), timelineOf(emptyList()))
    }
}
