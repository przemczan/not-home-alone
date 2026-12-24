package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.outsideCalendar
import com.nothomealone.calendar.data.outsideEvent
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import com.nothomealone.calendar.view.CalendarViewFixtures.occurrence
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Instant

/** Outside calendars' events among the family's own. */
class OutsideEventsTest {
    private val monday = LocalDate(2026, 12, 21)
    private val swimming = occurrence(participantIds = listOf("bob"), startsAt = "2026-12-21T17:00:00Z", endsAt = "2026-12-21T18:00:00Z")
    private val colours = mapOf("bob" to "teal")
    private val items = listOf(outsideEvent(), swimming)

    @Test
    fun anOutsideEventIsMarkedWithItsCalendarAndHasNoMembersColour() {
        val event = viewEventsOf(items, WARSAW, colours, listOf(outsideCalendar())).first()

        assertEquals(OutsideSource("school", "School", "teal", "Room 12"), event.outside)
        assertEquals(LocalDateTime(2026, 12, 21, 17, 0), event.start)
        assertNull(event.colour)
        assertEquals(emptyList(), event.participantIds)
    }

    @Test
    fun itsDotComesAfterTheMembersAndIsNotTakenForOne() {
        val events = viewEventsOf(items, WARSAW, colours, listOf(outsideCalendar()))

        assertEquals(listOf(DayDot("teal"), DayDot("teal", outside = true)), dotsByDay(events)[monday])
    }

    @Test
    fun pickingMembersLeavesItOut() {
        assertEquals(items, MemberFilter.ShowAll.applyTo(items))
        assertEquals(listOf(swimming), MemberFilter(listOf("bob")).applyTo(items))
    }

    @Test
    fun todayListsItAmongTheDaysEvents() {
        assertEquals(
            listOf("Parents' evening", "Swimming"),
            todayEventsOf(items, monday, WARSAW, colours, listOf(outsideCalendar())).map { it.title },
        )
    }

    @Test
    fun deadlinesAtTheSameTimeStandSideBySide() {
        val at = Instant.parse("2026-12-21T22:59:00Z")
        val deadlines = listOf("Essay", "Maths").map { outsideEvent(id = it, title = it).copy(startsAt = at, endsAt = at) }

        val blocks = timedBlocksOn(viewEventsOf(deadlines, WARSAW, colours), monday)

        assertEquals(listOf(0 to 2, 1 to 2), blocks.map { it.column to it.columns })
    }

    @Test
    fun anOpenEventIsFoundAgainAfterItsCalendarWasRefreshed() {
        val opened = ViewTarget.OutsideEvent("o1", "school", "2026-12-21T17:00", "Parents' evening")
        val refreshed = viewEventsOf(listOf(outsideEvent(id = "o9", title = "Trip"), outsideEvent(id = "o8")), WARSAW, colours)

        assertEquals("outside/o8", outsideEventFor(opened, refreshed)?.key)
        assertNull(outsideEventFor(opened, refreshed.take(1)))
    }
}
