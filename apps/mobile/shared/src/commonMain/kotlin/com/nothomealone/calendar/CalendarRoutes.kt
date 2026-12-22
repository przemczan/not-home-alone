package com.nothomealone.calendar

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.calendar.ui.CalendarScreen
import com.nothomealone.calendar.ui.birthdays.UpcomingBirthdaysScreen
import com.nothomealone.calendar.ui.comments.EventCommentsScreen
import com.nothomealone.calendar.ui.feed.CalendarFeedScreen
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import kotlinx.serialization.Serializable

/** Design 10.1 to 10.4, the calendar, its tab root. */
@Serializable
data object CalendarRoute

/**
 * One event at [occurrence], as a link opens it (`/calendar/events/<id>?at=<key>`): the calendar with the event's
 * sheet (design 10.6) over it; closing the sheet goes back to where the link was.
 */
@Serializable
data class CalendarEventRoute(
    val eventId: String,
    val occurrence: String? = null,
)

/** An event's comments at [occurrence] (null when it doesn't repeat), pushed over its sheet (design 10.6). */
@Serializable
data class CalendarEventCommentsRoute(
    val eventId: String,
    val occurrence: String? = null,
)

/** Upcoming birthdays: the 12 months from today, by month, pushed from Today's options and the calendar's overflow. */
@Serializable
data object UpcomingBirthdaysRoute

/** The member's phone calendar link, pushed from the calendar's overflow; a link just made never travels in a route. */
@Serializable
data object CalendarFeedRoute

/** Adds the calendar's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.calendarGraph(navigator: ShellNavigator) {
    composable<CalendarRoute> { UnmovedMainScreen { CalendarScreen(navigator = navigator) } }
    composable<CalendarEventRoute> { entry ->
        val route = entry.toRoute<CalendarEventRoute>()
        CalendarScreen(
            navigator = navigator,
            linkedEvent = ViewTarget.Event(route.eventId, route.occurrence),
            onLinkedEventClosed = navigator::back,
        )
    }
    composable<CalendarEventCommentsRoute> { entry ->
        val route = entry.toRoute<CalendarEventCommentsRoute>()
        EventCommentsScreen(eventId = route.eventId, occurrence = route.occurrence, onBack = navigator::back)
    }
    composable<UpcomingBirthdaysRoute> { UpcomingBirthdaysScreen(navigator = navigator) }
    composable<CalendarFeedRoute> { CalendarFeedScreen(navigator = navigator) }
}
