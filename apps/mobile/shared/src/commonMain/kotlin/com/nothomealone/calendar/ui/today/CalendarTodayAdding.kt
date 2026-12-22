package com.nothomealone.calendar.ui.today

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.createEventOn
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.eventPanel
import com.nothomealone.calendar.ui.event.rememberEventPanelsState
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
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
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

    /** The calendar's new event form; as on the calendar, a save opens the event's panel, which shows what was made. */
    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? =
        eventPanel(
            state = rememberEventPanelsState(form = EventFormRequest.New()),
            shownZone = deviceTimeZone(),
            navigator = navigator,
            snackbar = snackbar,
            onAllClosed = onClosed,
        )

    @Composable
    override fun typed(navigator: ShellNavigator): TodayTypedAdding {
        val repository: CalendarRepository = koinInject()
        val clock: Clock = koinInject()
        return TodayTypedAdding(
            label = stringResource(Res.string.calendar_today_mobile_event_today),
            sendLabel = stringResource(Res.string.calendar_today_mobile_add_event_today),
            add = { title ->
                val now = clock.now()
                val zone = deviceTimeZone()
                val event = repository.createEventOn(wallClockIn(now, zone).date, title, now, zone)
                getString(Res.string.calendar_today_mobile_added, event.title)
            },
        )
    }
}
