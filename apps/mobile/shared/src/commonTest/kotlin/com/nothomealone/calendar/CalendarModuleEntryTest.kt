package com.nothomealone.calendar

import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CalendarModuleEntryTest {
    private val everyView =
        setOf(CalendarQueries.OCCURRENCES, CalendarQueries.BIRTHDAYS, CalendarQueries.EVENT, CalendarQueries.MY_REMINDERS)

    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "calendar.event-created" to everyView,
                "calendar.event-changed" to everyView,
                "calendar.event-deleted" to everyView,
                "calendar.event-shown" to everyView,
                "calendar.comment-added" to setOf(CalendarQueries.COMMENTS),
                "calendar.comment-deleted" to setOf(CalendarQueries.COMMENTS),
                "calendar.outside-calendar-changed" to setOf(CalendarQueries.OUTSIDE_CALENDARS, CalendarQueries.OCCURRENCES),
                LiveProtocol.MODULE_SWITCHED to setOf(CalendarQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(CalendarQueries.ROOT),
            )

        assertEquals(table, CalendarModuleEntry.invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = CalendarModuleEntry.liveEvents

        assertEquals(7, events.size)
        assertTrue(events.all { it.startsWith("calendar.") })
    }

    @Test
    fun anEventLinkOpensItsSheetAtTheOccurrence() {
        assertEquals(CalendarEventRoute("e1", "2026-12-21T18:00"), route("/calendar/events/e1?at=2026-12-21T18%3A00"))
    }

    @Test
    fun anEventLinkWithoutAnOccurrenceOpensTheEvent() {
        assertEquals(CalendarEventRoute("e1", null), route("/calendar/events/e1"))
        // An empty occurrence is none.
        assertEquals(CalendarEventRoute("e1", null), route("/calendar/events/e1?at="))
    }

    @Test
    fun anyOtherCalendarPageOpensTheCalendar() {
        listOf(
            "/calendar",
            "/calendar/new",
            "/calendar/birthdays",
            "/calendar/events",
            "/calendar/events/e1/comments",
            "/calendar/settings/e1",
        ).forEach { assertNull(route(it), it) }
    }

    @Test
    fun anEventsLinkOpensItAgain() {
        val repeating = ViewTarget.Event("e1", "2026-12-21T18:00")
        val once = ViewTarget.Event("e2", null)

        assertEquals("/calendar/events/e2", CalendarModuleEntry.linkTo(once))
        assertEquals(CalendarEventRoute("e1", "2026-12-21T18:00"), route(CalendarModuleEntry.linkTo(repeating)))
        assertEquals(CalendarEventRoute("e2", null), route(CalendarModuleEntry.linkTo(once)))
    }

    private fun route(path: String): Any? = CalendarModuleEntry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
