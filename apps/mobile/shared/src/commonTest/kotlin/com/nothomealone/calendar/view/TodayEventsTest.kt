package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.view.CalendarViewFixtures.NEW_YORK
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.allDay
import com.nothomealone.calendar.view.CalendarViewFixtures.member
import com.nothomealone.calendar.view.CalendarViewFixtures.occurrence
import com.nothomealone.calendar.view.CalendarViewFixtures.profileBirthday
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class TodayEventsTest {
    private val colours = memberColoursOf(listOf(member("ann", "red"), member("bob", "orange")))
    private val today = LocalDate.parse("2026-10-19")

    @Test
    fun theCardLoadsTodayInItsZoneEveryEventTheMemberSees() {
        assertEquals(OccurrenceRange(today, today, "Europe/Warsaw", takingPart = false), todayRangeOf(today, WARSAW))
    }

    @Test
    fun todaysEventsAreAllDayFirstThenByStartWithoutBirthdays() {
        val items =
            listOf(
                occurrence(eventId = "evening"),
                occurrence(eventId = "morning", startsAt = "2026-10-19T06:00:00Z", endsAt = "2026-10-19T07:00:00Z"),
                allDay("2026-10-19", "2026-10-19", eventId = "holiday"),
                occurrence(
                    eventId = "grandma",
                    category = EventCategory.Birthday,
                    allDay = true,
                    start = "2026-10-19",
                    end = "2026-10-19",
                    startsAt = null,
                    endsAt = null,
                ),
                profileBirthday("bob", "2026-10-19"),
                // Kept from yesterday while today's loads.
                occurrence(eventId = "yesterday", startsAt = "2026-10-18T06:00:00Z", endsAt = "2026-10-18T07:00:00Z"),
            )

        assertEquals(
            listOf("event/holiday/-", "event/morning/-", "event/evening/-"),
            todayEventsOf(items, today, WARSAW, colours).map { it.key },
        )
    }

    @Test
    fun todayIsTheDayOnTheZonesClock() {
        // 23:00 UTC is 01:00 the next day in Warsaw, and 19:00 the same day in New York.
        val lateNight = occurrence(startsAt = "2026-10-19T23:00:00Z", endsAt = "2026-10-19T23:30:00Z")

        assertEquals(emptyList(), todayEventsOf(listOf(lateNight), today, WARSAW, colours))
        assertEquals(1, todayEventsOf(listOf(lateNight), today, NEW_YORK, colours).size)
    }

    @Test
    fun theCardRollsOverAtTheNextMidnightInTheZone() {
        assertEquals(
            Instant.parse("2026-10-19T22:00:00Z"),
            nextRollOver(Instant.parse("2026-10-19T21:59:00Z"), WARSAW),
        )
        // At midnight itself, today has just begun: the next roll-over is a day on.
        assertEquals(
            Instant.parse("2026-10-20T22:00:00Z"),
            nextRollOver(Instant.parse("2026-10-19T22:00:00Z"), WARSAW),
        )
    }

    @Test
    fun theNightTheClocksGoBackIsTwentyFiveHoursLong() {
        // Warsaw leaves summer time on 25 October 2026: its midnights are 22:00Z before and 23:00Z after.
        assertEquals(
            Instant.parse("2026-10-25T23:00:00Z"),
            nextRollOver(Instant.parse("2026-10-24T22:00:00Z"), WARSAW),
        )
    }
}
