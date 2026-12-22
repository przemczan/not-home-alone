package com.nothomealone.calendar.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.calendar.CalendarEventCommentsRoute
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventSheets
import com.nothomealone.calendar.ui.event.rememberEventSheetsState
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.newEventDraft
import com.nothomealone.calendar.view.newEventOf
import com.nothomealone.calendar.view.problems
import com.nothomealone.calendar.view.startOf
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_today_mobile_add_event_today
import com.nothomealone.resources.calendar_today_mobile_added
import com.nothomealone.resources.calendar_today_mobile_event
import com.nothomealone.resources.calendar_today_mobile_event_today
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock

/** Adding an event from Today: the calendar's form, or a typed title as an event all of today. */
object CalendarTodayAdding : TodayAdding {
    override val order: Int = 2

    override val label: StringResource = Res.string.calendar_today_mobile_event

    override val icon: DrawableResource = Res.drawable.ic_calendar_plus

    /** The calendar's new event form; as on the calendar, a save opens the event's sheet, which shows what was made. */
    @Composable
    override fun Form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ) {
        val sheets = rememberEventSheetsState()
        // Not over the event saved, whose sheet is open again when the member comes back from its comments.
        LaunchedEffect(sheets) { if (sheets.opened == null) sheets.startForm(EventFormRequest.New()) }
        EventSheets(
            state = sheets,
            shownZone = deviceTimeZone(),
            navigator = navigator,
            onOpenComments = { navigator.push(CalendarEventCommentsRoute(it.eventId, it.occurrence)) },
            onAllClosed = onClosed,
        )
    }

    @Composable
    override fun typed(navigator: ShellNavigator): TodayTypedAdding {
        val repository: CalendarRepository = koinInject()
        val clock: Clock = koinInject()
        return TodayTypedAdding(
            label = stringResource(Res.string.calendar_today_mobile_event_today),
            sendLabel = stringResource(Res.string.calendar_today_mobile_add_event_today),
            add = { title ->
                val event = repository.createEventToday(title, clock, deviceTimeZone())
                getString(Res.string.calendar_today_mobile_added, event.title)
            },
        )
    }
}

/**
 * Makes [title] an event all of today in [zone], else as the form starts one. It throws when the save fails, and for a
 * title the form wouldn't take.
 */
internal suspend fun CalendarRepository.createEventToday(
    title: String,
    clock: Clock,
    zone: TimeZone,
): CalendarEvent {
    val now = clock.now()
    val today = NewEventStart(startOf(wallClockIn(now, zone).date))
    val draft = newEventDraft(now, zone.id, picked = today).copy(title = title.trim(), allDay = true)
    require(draft.problems().isEmpty() && draft.title.length <= EVENT_TITLE_MAX_LENGTH) { "The form doesn't take this title" }
    return createEvent(newEventOf(draft))
}
