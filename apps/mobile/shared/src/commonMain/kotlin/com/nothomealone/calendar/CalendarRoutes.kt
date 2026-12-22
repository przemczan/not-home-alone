package com.nothomealone.calendar

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.calendar.ui.CalendarScreen
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysScreen
import com.nothomealone.calendar.ui.feed.CalendarFeedScreen
import com.nothomealone.calendar.ui.reminders.CalendarRemindersScreen
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable

/** Design 10.1 to 10.4, the calendar, its tab root. */
@Serializable
data object CalendarRoute

/**
 * One event at [occurrence], as a link opens it (`/calendar/events/<id>?at=<key>`): the calendar with the event's
 * panel (design 10.6) open; closing it goes back to where the link was.
 */
@Serializable
data class CalendarEventRoute(
    val eventId: String,
    val occurrence: String? = null,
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
    composable<UpcomingBirthdaysRoute> { UpcomingBirthdaysScreen(navigator = navigator) }
    composable<CalendarFeedRoute> { CalendarFeedScreen(navigator = navigator) }
    composable<CalendarRemindersRoute> { CalendarRemindersScreen(navigator = navigator) }
}
