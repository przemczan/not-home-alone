package com.nothomealone.calendar.ui.outside

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.ui.components.eventColour
import com.nothomealone.calendar.ui.components.outsideCalendarName
import com.nothomealone.calendar.ui.components.viewEventTitle
import com.nothomealone.calendar.ui.components.viewEventWhenStatus
import com.nothomealone.calendar.ui.event.eventGonePanel
import com.nothomealone.calendar.ui.event.eventNotLoadedPanel
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_event_mobile_no_maps_app
import com.nothomealone.resources.calendar_outside_event_gone
import com.nothomealone.resources.calendar_outside_event_open_in_maps
import com.nothomealone.resources.calendar_outside_event_source
import com.nothomealone.resources.calendar_outside_event_unnamed
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_rss
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.OutsideMark
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/** Which outside event's panel is open on a screen, if any. */
@Stable
class OutsideEventPanelState(
    opened: OpenedOutsideEvent? = null,
) {
    var opened: OpenedOutsideEvent? by mutableStateOf(opened)
        private set

    fun open(event: OpenedOutsideEvent) {
        opened = event
    }

    internal fun close() {
        opened = null
    }
}

/** The panel's state, the event open saved, so its panel is open again when the member comes back to the screen. */
@Composable
fun rememberOutsideEventPanelState(opened: OpenedOutsideEvent? = null): OutsideEventPanelState =
    rememberSaveable(saver = OpenedEventSaver) { OutsideEventPanelState(opened) }

private val OpenedEventSaver: Saver<OutsideEventPanelState, List<String>> =
    Saver(
        save = { state -> state.opened?.let(::savedOf).orEmpty() },
        restore = { saved -> OutsideEventPanelState(if (saved.isEmpty()) null else openedOf(saved)) },
    )

private fun savedOf(opened: OpenedOutsideEvent): List<String> =
    with(opened) {
        listOf(target.id, target.calendarId, target.start, target.title) +
            listOf(range.from.toString(), range.to.toString(), range.timeZone, range.takingPart.toString())
    }

private fun openedOf(saved: List<String>): OpenedOutsideEvent {
    val (id, calendarId, start, title) = saved
    val (from, to, timeZone, takingPart) = saved.drop(4)
    return OpenedOutsideEvent(
        ViewTarget.OutsideEvent(id, calendarId, start, title),
        OccurrenceRange(LocalDate.parse(from), LocalDate.parse(to), timeZone, takingPart.toBoolean()),
    )
}

/**
 * The panel for a screen's dock while an outside event is open through [state], or null. [onOpenCalendar] opens the
 * calendar it comes from, and [onClosed] follows once the panel closed.
 */
@Composable
fun outsideEventPanel(
    state: OutsideEventPanelState,
    snackbar: SnackbarHostState,
    onOpenCalendar: (calendarId: String) -> Unit,
    onClosed: () -> Unit = {},
): DockPanel? {
    val opened = state.opened ?: return null
    val owner = rememberOwnViewModelStoreOwner(opened)
    return openedOutsideEventPanel(
        viewModel = koinViewModel(viewModelStoreOwner = owner) { parametersOf(opened) },
        shownZone = TimeZone.of(opened.range.timeZone),
        snackbar = snackbar,
        onOpenCalendar = onOpenCalendar,
        onClose = {
            state.close()
            onClosed()
        },
    )
}

/** The panel of the event of [viewModel]. It is read-only, so its dock has the cross alone. */
@Composable
internal fun openedOutsideEventPanel(
    viewModel: OutsideEventViewModel,
    shownZone: TimeZone,
    snackbar: SnackbarHostState,
    onOpenCalendar: (calendarId: String) -> Unit,
    onClose: () -> Unit,
    maps: MapsLauncher = koinInject(),
    clock: Clock = koinInject(),
): DockPanel {
    val loaded by viewModel.event.collectAsStateWithLifecycle()
    // The screen's: what is said outlives the panel.
    val scope = LocalLifecycleOwner.current.lifecycleScope
    return when (val state = loaded) {
        LoadState.Loading -> {
            DockPanel(PANEL_KEY, stringResource(Res.string.calendar_outside_event_unnamed), onClose) { LoadingRows(rows = LOADING_ROWS) }
        }

        is LoadState.Error -> {
            eventNotLoadedPanel(PANEL_KEY, state.cause, viewModel::refresh, onClose)
        }

        is LoadState.Content -> {
            val event = state.data ?: return eventGonePanel(PANEL_KEY, stringResource(Res.string.calendar_outside_event_gone), onClose)
            DockPanel(PANEL_KEY, viewEventTitle(event), onClose) {
                OutsideEventDetails(
                    event = event,
                    thisYear = wallClockIn(clock.now(), shownZone).year,
                    onOpenPlace = { place ->
                        if (!maps.openPlace(place)) {
                            scope.launch { snackbar.show(getString(Res.string.calendar_event_mobile_no_maps_app)) }
                        }
                    },
                    onOpenCalendar = onOpenCalendar,
                )
            }
        }
    }
}

@Composable
private fun OutsideEventDetails(
    event: ViewEvent,
    thisYear: Int,
    onOpenPlace: (String) -> Unit,
    onOpenCalendar: (calendarId: String) -> Unit,
) {
    val source = event.outside ?: return
    val colour = eventColour(source.colour)
    PanelTitle(
        title = viewEventTitle(event),
        supporting = viewEventWhenStatus(event, thisYear),
        trailing = { OutsideMark(colour) },
    )
    if (event.place.isNotBlank()) {
        DetailRow(
            text = event.place,
            icon = Res.drawable.ic_map_pin,
            supporting = stringResource(Res.string.calendar_outside_event_open_in_maps),
            onClick = { onOpenPlace(event.place) },
            modifier = Modifier.testTag("outside-event-place"),
        )
    }
    if (source.description.isNotBlank()) DetailRow(text = source.description, icon = Res.drawable.ic_file_text)
    DetailRow(
        text = outsideCalendarName(source),
        icon = Res.drawable.ic_rss,
        iconTint = colour.foreground,
        supporting = stringResource(Res.string.calendar_outside_event_source),
        onClick = { onOpenCalendar(source.calendarId) },
        modifier = Modifier.testTag("outside-event-calendar"),
    )
}

private const val PANEL_KEY = "outside-event"
private const val LOADING_ROWS = 3
