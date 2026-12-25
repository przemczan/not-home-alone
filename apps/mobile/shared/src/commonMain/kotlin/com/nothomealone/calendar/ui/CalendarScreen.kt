package com.nothomealone.calendar.ui

import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.CalendarFeedRoute
import com.nothomealone.calendar.CalendarRemindersRoute
import com.nothomealone.calendar.OutsideCalendarsRoute
import com.nothomealone.calendar.UpcomingBirthdaysRoute
import com.nothomealone.calendar.ui.components.calendarTitle
import com.nothomealone.calendar.ui.components.shortWeek
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.eventPanel
import com.nothomealone.calendar.ui.event.rememberEventPanelsState
import com.nothomealone.calendar.ui.outside.OpenedOutsideEvent
import com.nothomealone.calendar.ui.outside.outsideEventPanel
import com.nothomealone.calendar.ui.outside.rememberOutsideEventPanelState
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.calendar.view.newEventStartAt
import com.nothomealone.calendar.view.nextWholeHour
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_save_failed
import com.nothomealone.resources.calendar_screens_added
import com.nothomealone.resources.calendar_screens_events_today
import com.nothomealone.resources.calendar_screens_family_time
import com.nothomealone.resources.calendar_screens_for_you
import com.nothomealone.resources.calendar_screens_getting
import com.nothomealone.resources.calendar_screens_mine
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.shortDay
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.time.nowEachMinute
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.math.abs
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The calendar's tab root: [CalendarContent] wired to [viewModel], with the panels an event opens in ([eventPanel]).
 * A profile birthday opens the member's profile: the member's own, or their page. Given a [linkedEvent] or a
 * [linkedOutsideEvent], its panel is open at first, and [onLinkedEventClosed] follows once it closed.
 */
@Composable
fun CalendarScreen(
    navigator: ShellNavigator,
    linkedEvent: ViewTarget.Event? = null,
    linkedOutsideEvent: OpenedOutsideEvent? = null,
    onLinkedEventClosed: () -> Unit = {},
    viewModel: CalendarViewModel = koinViewModel(),
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    // The now line moves on each minute, as the web's use-now.ts.
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val eventPanels = rememberEventPanelsState(opened = linkedEvent)
    val outsideEvent = rememberOutsideEventPanelState(opened = linkedOutsideEvent)
    val snackbar = rememberSnackbarHostState()
    val find = rememberFindText()
    var fromLink by rememberSaveable { mutableStateOf(linkedEvent != null || linkedOutsideEvent != null) }
    val onEventClosed = {
        if (fromLink) {
            fromLink = false
            onLinkedEventClosed()
        }
    }
    CalendarNotices(viewModel.notices, snackbar, find, today = uiState.today)
    LaunchedEffect(viewModel, find) { snapshotFlow { find.text }.collect(viewModel::onFind) }
    CalendarContent(
        uiState = uiState,
        now = now,
        snackbar = snackbar,
        find = find,
        found = { viewModel.found.collectAsStateWithLifecycle().value },
        options = { viewModel.options.collectAsStateWithLifecycle().value },
        actions =
            CalendarActions(
                onViewChange = viewModel::onViewChange,
                onDatePick = viewModel::onDatePick,
                onOpenDay = viewModel::onOpenDay,
                onStep = viewModel::onStep,
                onToday = viewModel::onToday,
                onRefresh = viewModel::refresh,
                onToggleMember = viewModel::onToggleMember,
                onShowAll = viewModel::onShowAll,
                onTakingPartChange = viewModel::onTakingPartChange,
                onFamilyTimeChange = viewModel::onFamilyTimeChange,
                onOpenItem = { event ->
                    when (val target = event.target) {
                        is ViewTarget.Event -> eventPanels.open(target)
                        is ViewTarget.OutsideEvent -> outsideEvent.open(OpenedOutsideEvent(target, uiState.occurrenceRange))
                        is ViewTarget.Profile -> openMemberProfile(navigator, target.memberId, uiState.permissions.memberId)
                    }
                },
                onNewEvent = { start -> eventPanels.startForm(EventFormRequest.New(start)) },
                onAdd = viewModel::onAdd,
                onUpcomingBirthdays = { navigator.push(UpcomingBirthdaysRoute) },
                onReminders = { navigator.push(CalendarRemindersRoute) },
                onOutsideCalendars = { navigator.push(OutsideCalendarsRoute()) },
                onPhoneCalendar = { navigator.push(CalendarFeedRoute) },
            ),
        eventPanel = {
            eventPanel(
                state = eventPanels,
                shownZone = uiState.zone.shown,
                navigator = navigator,
                snackbar = snackbar,
                onAllClosed = onEventClosed,
            ) ?: outsideEventPanel(
                state = outsideEvent,
                snackbar = snackbar,
                onOpenCalendar = { navigator.push(OutsideCalendarsRoute(it)) },
                onClosed = onEventClosed,
            )
        },
    )
}

/** Shows each of [notices] on [snackbar]; a title that couldn't be added goes back into the field, unless another is there. */
@Composable
private fun CalendarNotices(
    notices: Flow<CalendarNotice>,
    snackbar: SnackbarHostState,
    find: FindText,
    today: LocalDate,
) {
    var added by remember { mutableStateOf<CalendarNotice.Added?>(null) }
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            when (notice) {
                is CalendarNotice.Added -> {
                    added = notice
                }

                is CalendarNotice.NotAdded -> {
                    if (find.text.isEmpty()) find.input.setTextAndPlaceCursorAtEnd(notice.title)
                    launch { snackbar.show(getString(Res.string.calendar_form_save_failed)) }
                }
            }
        }
    }
    added?.let { event ->
        val text = stringResource(Res.string.calendar_screens_added, event.title, shortDayAndMonth(event.day, today))
        LaunchedEffect(event) {
            snackbar.show(text)
            added = null
        }
    }
}

/** A profile birthday's member: the signed-in member's own profile, or another member's page. */
internal fun openMemberProfile(
    navigator: ShellNavigator,
    memberId: String,
    signedInId: String?,
) {
    if (memberId == signedInId) navigator.push(ProfileRoute()) else navigator.openLink("/members/$memberId")
}

/** What the calendar's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class CalendarActions(
    val onViewChange: (CalendarView) -> Unit = {},
    val onDatePick: (LocalDate) -> Unit = {},
    val onOpenDay: (LocalDate) -> Unit = {},
    val onStep: (Int) -> Unit = {},
    val onToday: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onToggleMember: (String) -> Unit = {},
    val onShowAll: () -> Unit = {},
    val onTakingPartChange: (Boolean) -> Unit = {},
    val onFamilyTimeChange: (Boolean) -> Unit = {},
    /** An item tapped: an event's panel, or a member's profile. */
    val onOpenItem: (ViewEvent) -> Unit = {},
    /** New event, from the plus or an empty hour, with where it starts; null at the next whole hour. */
    val onNewEvent: (NewEventStart?) -> Unit = {},
    /** A title typed in the dock's field, for an event all of the picked day. */
    val onAdd: (String) -> Unit = {},
    val onUpcomingBirthdays: () -> Unit = {},
    val onReminders: () -> Unit = {},
    val onOutsideCalendars: () -> Unit = {},
    val onPhoneCalendar: () -> Unit = {},
)

/**
 * The calendar as drawn from [uiState] at [now]: its dates on top ([CalendarDates]) and the view under them, which a
 * sideways swipe steps through and a pull loads again. The dock's field finds an event or adds the one typed to the
 * picked day; its dots open the views, whose events show and the calendar's own screens. With edit, the plus and a
 * tap on an empty hour start a new event. A panel an event opens ([eventPanel]) goes before the screen's own.
 * [found] and [options] are read only while their panels show.
 */
@Composable
internal fun CalendarContent(
    uiState: CalendarUiState,
    now: Instant,
    actions: CalendarActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    find: FindText = rememberFindText(),
    found: @Composable () -> EventsFound = { EventsFound() },
    options: @Composable () -> CalendarOptions = { CalendarOptions() },
    eventPanel: @Composable () -> DockPanel? = { null },
) {
    val familyZone = uiState.zone.family ?: uiState.zone.device
    val events = (uiState.events as? LoadState.Content)?.data.orEmpty()
    val input = ViewInput(uiState, events, uiState.members.associateBy { it.id }, wallClockIn(now, uiState.zone.shown))
    var panel by remember { mutableStateOf<CalendarPanel?>(null) }
    ScreenLayout(
        title = calendarTitle(uiState.date, uiState.today),
        status = calendarStatus(input),
        filters = if (uiState.filterOn || uiState.zone.familyTime) ({ ActiveFilters(uiState, actions) }) else null,
        dates = { Column(modifier = Modifier.swipeToStep(actions.onStep)) { CalendarDates(input, actions) } },
        dock = { dock ->
            CalendarDock(
                dock = dock,
                input = input,
                find = find,
                actions = actions,
                snackbar = snackbar,
                onOptions = { panel = CalendarPanel.Options },
                onNewEvent = { actions.onNewEvent(newEventStartOn(uiState.date, uiState.today, now, familyZone)) },
                panel =
                    eventPanel()
                        ?: calendarPanel(panel, onOpen = { panel = it }, onClose = { panel = null }, input, find, found, options, actions),
            )
        },
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().swipeToStep(actions.onStep)) {
            RefreshableLists(onRefresh = actions.onRefresh) {
                CalendarViewBody(
                    input = input,
                    actions = actions,
                    onMore = { day, more -> panel = CalendarPanel.More(day, more) },
                    onEmptySlot =
                        if (uiState.permissions.mayEdit && !uiState.offline) {
                            { clock -> actions.onNewEvent(newEventStartAt(clock, uiState.zone.shown, familyZone)) }
                        } else {
                            null
                        },
                    padding = padding,
                )
            }
        }
    }
}

/** What the calendar shows, in one line: its state, or how much is on in the day or week picked. */
@Composable
private fun calendarStatus(input: ViewInput): ScreenStatus {
    val state = input.uiState
    val loaded = state.events
    return when {
        state.offline -> offlineStatus(asOf = (loaded as? LoadState.Content)?.let { timeOf(it.loadedAt, state) })
        loaded == LoadState.Loading || state.daysLoading -> gettingStatus(Res.string.calendar_screens_getting)
        loaded is LoadState.Error -> couldNotLoadStatus()
        loaded is LoadState.Content && loaded.staleError != null -> couldNotLoadStatus(asOf = timeOf(loaded.loadedAt, state))
        else -> ScreenStatus(plannedText(input))
    }
}

private fun timeOf(
    instant: Instant,
    state: CalendarUiState,
): String = clockText(wallClockIn(instant, state.zone.shown).time)

@Composable
private fun plannedText(input: ViewInput): String {
    val state = input.uiState
    if (state.view == CalendarView.Week) {
        return "${shortWeek(state.range.from, state.range.to)} · ${countText(input.events.size)}"
    }
    val events = eventsOn(input.events, state.date)
    val mine = events.count { state.permissions.memberId in it.participantIds }
    return when {
        state.view == CalendarView.Day && mine in 1..<events.size -> {
            "${shortDay(state.date)} · ${countText(events.size)}, ${pluralStringResource(Res.plurals.calendar_screens_for_you, mine, mine)}"
        }

        state.date != state.today -> {
            "${shortDay(state.date)} · ${countText(events.size)}"
        }

        events.isEmpty() -> {
            countText(0)
        }

        else -> {
            pluralStringResource(Res.plurals.calendar_screens_events_today, events.size, events.size)
        }
    }
}

/** What narrows the events shown, and the family's time when the member chose it, each taken off by a tap. */
@Composable
private fun ActiveFilters(
    uiState: CalendarUiState,
    actions: CalendarActions,
) {
    ChipRow {
        if (uiState.takingPart) {
            ActiveFilterChip(stringResource(Res.string.calendar_screens_mine), onRemove = { actions.onTakingPartChange(false) })
        }
        uiState.members.filter { uiState.filter.isPicked(it.id) }.forEach { member ->
            ActiveFilterChip(greetingName(member.displayName), onRemove = { actions.onToggleMember(member.id) })
        }
        if (uiState.zone.familyTime) {
            ActiveFilterChip(
                text = stringResource(Res.string.calendar_screens_family_time, uiState.zone.shownName),
                onRemove = { actions.onFamilyTimeChange(false) },
            )
        }
    }
}

/**
 * Where New event starts from the picked [date]: at the next whole hour on the family's clock, on [date]
 * unless that is [today].
 */
internal fun newEventStartOn(
    date: LocalDate,
    today: LocalDate,
    now: Instant,
    familyZone: TimeZone,
): NewEventStart? = if (date == today) null else NewEventStart.At(LocalDateTime(date, nextWholeHour(now, familyZone).time))

private val SWIPE_THRESHOLD = 72.dp

/** A sideways swipe past the threshold steps to the next ([onStep] 1, swiping left) or the previous (-1). */
@Composable
private fun Modifier.swipeToStep(onStep: (Int) -> Unit): Modifier {
    val threshold = with(LocalDensity.current) { SWIPE_THRESHOLD.toPx() }
    val currentOnStep by rememberUpdatedState(onStep)
    var dragged by remember { mutableFloatStateOf(0f) }
    return draggable(
        state = rememberDraggableState { delta -> dragged += delta },
        orientation = Orientation.Horizontal,
        onDragStarted = { dragged = 0f },
        onDragStopped = {
            if (abs(dragged) >= threshold) currentOnStep(if (dragged < 0) 1 else -1)
            dragged = 0f
        },
    )
}
