package com.nothomealone.calendar

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.calendar.ui.CalendarScreen
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysScreen
import com.nothomealone.calendar.ui.feed.CalendarFeedScreen
import com.nothomealone.calendar.ui.outside.OpenedOutsideEvent
import com.nothomealone.calendar.ui.outside.OutsideCalendarsScreen
import com.nothomealone.calendar.ui.reminders.CalendarRemindersScreen
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.todayRangeOf
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.serialization.Serializable

/** The calendar, its tab root. */
@Serializable
data object CalendarRoute

/**
 * One event at [occurrence], as a link opens it (`/calendar/events/<id>?at=<key>`): the calendar with the event's
 * panel open; closing it goes back to where the link was.
 */
@Serializable
data class CalendarEventRoute(
    val eventId: String,
    val occurrence: String? = null,
)

/**
 * An outside calendar's event of Today, on [day]: the calendar with its read-only panel open; closing it goes back to
 * Today. No link leads to one.
 */
@Serializable
data class OutsideEventRoute(
    val id: String,
    val calendarId: String,
    val start: String,
    val day: String,
    /** With a default, as an empty one, which an outside event may have, can't be a part of the route's path. */
    val title: String = "",
) {
    constructor(event: ViewTarget.OutsideEvent, day: LocalDate) :
        this(event.id, event.calendarId, event.start, day.toString(), event.title)

    /** The event among [day]'s in [zone], as Today loaded them. */
    fun opened(zone: TimeZone): OpenedOutsideEvent =
        OpenedOutsideEvent(ViewTarget.OutsideEvent(id, calendarId, start, title), todayRangeOf(LocalDate.parse(day), zone))
}

/**
 * The outside calendars, pushed from the calendar's options, or from an outside event with its calendar, [calendarId],
 * open. A calendar's link never travels in a route.
 */
@Serializable
data class OutsideCalendarsRoute(
    val calendarId: String? = null,
)

/** Upcoming birthdays: the 12 months from today, by month, pushed from Today's options and the calendar's. */
@Serializable
data object UpcomingBirthdaysRoute

/** The member's phone calendar link, pushed from the calendar's options; a link just made never travels in a route. */
@Serializable
data object CalendarFeedRoute

/** When the calendar reminds the member by default, pushed from the calendar's and the birthdays' options. */
@Serializable
data object CalendarRemindersRoute

/** Adds the calendar's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.calendarGraph(navigator: ShellNavigator) {
    composable<CalendarRoute> { CalendarScreen(navigator = navigator) }
    composable<CalendarEventRoute> { entry ->
        val route = entry.toRoute<CalendarEventRoute>()
        CalendarScreen(
            navigator = navigator,
            linkedEvent = ViewTarget.Event(route.eventId, route.occurrence),
            onLinkedEventClosed = navigator::back,
        )
    }
    composable<OutsideEventRoute> { entry ->
        CalendarScreen(
            navigator = navigator,
            linkedOutsideEvent = entry.toRoute<OutsideEventRoute>().opened(deviceTimeZone()),
            onLinkedEventClosed = navigator::back,
        )
    }
    composable<OutsideCalendarsRoute> { entry ->
        OutsideCalendarsScreen(navigator = navigator, calendarId = entry.toRoute<OutsideCalendarsRoute>().calendarId)
    }
    composable<UpcomingBirthdaysRoute> { UpcomingBirthdaysScreen(navigator = navigator) }
    composable<CalendarFeedRoute> { CalendarFeedScreen(navigator = navigator) }
    composable<CalendarRemindersRoute> { CalendarRemindersScreen(navigator = navigator) }
}
