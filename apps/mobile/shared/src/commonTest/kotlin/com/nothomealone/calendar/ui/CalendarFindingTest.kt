package com.nothomealone.calendar.ui

import com.nothomealone.calendar.data.outsideEvent
import com.nothomealone.calendar.ui.components.viewEventEnd
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.occurrence
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.viewEventsOf
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals

/** What the dock's field finds, and how a row says when an event ends. */
class CalendarFindingTest {
    private val now = LocalDateTime(2026, 10, 19, 12, 0)

    /** An hour of [eventId] at 18:00 in Warsaw on [day], in October before the clocks change. */
    private fun at(
        day: String,
        eventId: String = "swimming",
    ): ViewEvent =
        viewEventsOf(
            listOf(
                occurrence(
                    eventId = eventId,
                    occurrence = "${day}T18:00",
                    startsAt = "${day}T16:00:00Z",
                    endsAt = "${day}T17:00:00Z",
                ),
            ),
            WARSAW,
            emptyMap(),
        ).single()

    private fun found(
        onPhone: List<ViewEvent>,
        onServer: List<ViewEvent>,
    ): List<Pair<String, String>> =
        foundEvents("swim", onPhone, onServer, now).map { it.target.key.substringBefore("/2") to it.start.date.toString() }

    @Test
    fun aRepeatingEventIsFoundOnceAtItsNextTimeWhicheverDaysThePhoneHolds() {
        val next = at("2026-10-20")

        assertEquals(listOf("event/swimming" to "2026-10-20"), found(listOf(at("2026-10-06"), at("2026-10-13")), listOf(next)))
        assertEquals(listOf("event/swimming" to "2026-10-20"), found(listOf(at("2026-10-23")), listOf(next)))
        assertEquals(listOf("event/swimming" to "2026-10-20"), found(listOf(at("2026-10-13"), next), listOf(at("2026-10-23"))))
    }

    @Test
    fun outsideEventsAreNotFound() {
        val outside = viewEventsOf(listOf(outsideEvent(title = "Swimming gala")), WARSAW, emptyMap())

        assertEquals(emptyList(), found(outside, emptyList()))
    }

    @Test
    fun whatOnlyTheServerHasComesAfterThePhonesOwn() {
        val events = found(listOf(at("2026-10-22")), listOf(at("2026-10-20", eventId = "camp")))

        assertEquals(listOf("event/swimming" to "2026-10-22", "event/camp" to "2026-10-20"), events)
    }

    @Test
    fun anEventOverSeveralDaysSaysItsEndOnlyWhereItIsLessThanADayAway() {
        val trip = at("2026-10-16").copy(end = LocalDateTime(2026, 10, 18, 14, 0))

        assertEquals(listOf(null, null, "14:00"), listOf(16, 17, 18).map { viewEventEnd(trip, LocalDate(2026, 10, it)) })
        assertEquals("01:00", viewEventEnd(trip.copy(end = LocalDateTime(2026, 10, 17, 1, 0)), LocalDate(2026, 10, 16)))
    }
}
