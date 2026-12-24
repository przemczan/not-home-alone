package com.nothomealone.calendar.ui.event

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.modules.NewEventRequest
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_make_event
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource

/** The calendar's new event form for other modules' screens; as on the calendar, a save opens the event's panel. */
object CalendarNewEvent : NewEventSlot {
    override val label: StringResource = Res.string.calendar_form_make_event

    override val icon: DrawableResource = Res.drawable.ic_calendar_plus

    @Composable
    override fun form(
        request: NewEventRequest,
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? =
        eventPanel(
            state = rememberEventPanelsState(form = formRequestOf(request)),
            shownZone = deviceTimeZone(),
            navigator = navigator,
            snackbar = snackbar,
            onAllClosed = onClosed,
        )
}

/** [request] as the event form takes it, its title cut to an event's limit. */
internal fun formRequestOf(request: NewEventRequest): EventFormRequest.New =
    EventFormRequest.New(
        start =
            when (val start = request.start) {
                is NewEventRequest.Start.Day -> NewEventStart.AllDay(start.date)
                is NewEventRequest.Start.DayAndTime -> NewEventStart.At(start.clock)
            },
        title = request.title.take(EVENT_TITLE_MAX_LENGTH),
        titleTyped = false,
    )
