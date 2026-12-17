package com.nothomealone.calendar

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.calendar.ui.CalendarScreen
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.shell.ShellNavigator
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
}
