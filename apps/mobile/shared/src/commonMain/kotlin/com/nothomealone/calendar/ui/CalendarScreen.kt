package com.nothomealone.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.ui.components.RangeBar
import com.nothomealone.calendar.ui.components.TimeZoneBar
import com.nothomealone.calendar.ui.components.rangeTitle
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.EventFormSheet
import com.nothomealone.calendar.ui.event.EventSheet
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.NewEventStart
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.calendar.view.newEventStartAt
import com.nothomealone.calendar.view.nextWholeHour
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_filter_members
import com.nothomealone.resources.calendar_filter_mobile_filter_on
import com.nothomealone.resources.calendar_load_failed
import com.nothomealone.resources.calendar_load_failed_hint
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.calendar_states_try_again
import com.nothomealone.resources.calendar_toolbar_new_event
import com.nothomealone.resources.calendar_views_day
import com.nothomealone.resources.calendar_views_list
import com.nothomealone.resources.calendar_views_month
import com.nothomealone.resources.calendar_views_week
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_users
import com.nothomealone.shell.OwnViewModelStore
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dot
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.math.abs
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Designs 10.1 to 10.5, the calendar's tab root: [CalendarContent] wired to [viewModel], with the sheets it
 * opens. An event opens its sheet (10.6), whose Edit opens the form (10.7); a save opens the sheet again on
 * the event saved. A profile birthday opens the member's profile: the member's own, or their page. Given a
 * [linkedEvent], its sheet is open at first, and [onLinkedEventClosed] follows once it, or the form opened
 * from it, closed.
 */
@Composable
fun CalendarScreen(
    navigator: ShellNavigator,
    linkedEvent: ViewTarget.Event? = null,
    onLinkedEventClosed: () -> Unit = {},
    viewModel: CalendarViewModel = koinViewModel(),
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var sheets by remember { mutableStateOf(CalendarSheets(opened = linkedEvent, fromLink = linkedEvent != null)) }
    val closeLinked = {
        if (sheets.fromLink) {
            sheets = sheets.copy(fromLink = false)
            onLinkedEventClosed()
        }
    }
    CalendarContent(
        uiState = uiState,
        now = clock.now(),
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
                        is ViewTarget.Event -> {
                            sheets = sheets.copy(opened = target)
                        }

                        is ViewTarget.Profile -> {
                            if (target.memberId == uiState.permissions.memberId) {
                                navigator.push(ProfileRoute)
                            } else {
                                navigator.openLink("/members/${target.memberId}")
                            }
                        }
                    }
                },
                onNewEvent = { start -> sheets = sheets.copy(form = EventFormRequest.New(start)) },
            ),
    )
    // Each sheet's view models go with it, so opening one again starts afresh.
    sheets.opened?.let { opened ->
        key(opened) {
            OwnViewModelStore {
                EventSheet(
                    eventId = opened.eventId,
                    occurrence = opened.occurrence,
                    shownZone = uiState.zone.shown,
                    onDismiss = {
                        sheets = sheets.copy(opened = null)
                        closeLinked()
                    },
                    onEdit = { event -> sheets = sheets.copy(opened = null, form = EventFormRequest.Edit(event)) },
                )
            }
        }
    }
    sheets.form?.let { request ->
        key(request) {
            OwnViewModelStore {
                EventFormSheet(
                    request = request,
                    onDismiss = {
                        sheets = sheets.copy(form = null)
                        if (sheets.opened == null) closeLinked()
                    },
                    onSaved = { event: CalendarEvent -> sheets = sheets.copy(opened = ViewTarget.Event(event.id, event.occurrence)) },
                )
            }
        }
    }
}

/** The sheets open over the calendar: an event's, the form's, and whether they began at a link. */
private data class CalendarSheets(
    val opened: ViewTarget.Event? = null,
    val form: EventFormRequest? = null,
    val fromLink: Boolean = false,
)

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
    /** An item tapped: an event's sheet, or a member's profile. */
    val onOpenItem: (ViewEvent) -> Unit = {},
    /** New event, from the button or an empty hour, with where it starts; null at the next whole hour. */
    val onNewEvent: (NewEventStart?) -> Unit = {},
)

/**
 * The calendar as drawn from [uiState] at [now] (designs 10.1 to 10.5): the top bar with the people action,
 * which carries a dot while a filter is on and opens [CalendarFilterSheet]; the views' switch; the time-zone
 * bar; the range with Today and the arrows; then the view, which a sideways swipe steps through and a pull
 * loads again. With edit, "New event" and a tap on an empty hour start a new event.
 */
@Composable
internal fun CalendarContent(
    uiState: CalendarUiState,
    now: Instant,
    actions: CalendarActions,
    modifier: Modifier = Modifier,
    filterSheet: BottomSheetState = rememberBottomSheetState(),
) {
    val scope = rememberCoroutineScope()
    val familyZone = uiState.zone.family ?: uiState.zone.device
    val mayEdit = uiState.permissions.mayEdit
    val events = (uiState.events as? LoadState.Content)?.data.orEmpty()
    val input = ViewInput(uiState, events, uiState.members.associateBy { it.id }, wallClockIn(now, uiState.zone.shown))
    Box(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        Column(modifier = Modifier.fillMaxSize()) {
            TabRootTopBar(
                title = stringResource(Res.string.calendar_name),
                actions = { PeopleAction(filterOn = uiState.filterOn, onClick = { scope.launch { filterSheet.show() } }) },
            )
            ViewSwitch(view = uiState.view, onViewChange = actions.onViewChange)
            TimeZoneBar(zone = uiState.zone, onFamilyTimeChange = actions.onFamilyTimeChange)
            RangeBar(title = rangeTitle(uiState.view, uiState.date, uiState.range), onToday = actions.onToday, onStep = actions.onStep)
            (uiState.events as? LoadState.Error)?.let {
                CalendarLoadFailed(
                    onRetry = actions.onRefresh,
                    modifier = Modifier.padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
                )
            }
            Box(modifier = Modifier.weight(1f).fillMaxWidth().swipeToStep(actions.onStep)) {
                RefreshableLists(onRefresh = actions.onRefresh) {
                    CalendarViewBody(
                        input = input,
                        actions = actions,
                        onEmptySlot =
                            if (mayEdit) {
                                { clock -> actions.onNewEvent(newEventStartAt(clock, uiState.zone.shown, familyZone)) }
                            } else {
                                null
                            },
                    )
                }
            }
        }
        if (mayEdit) {
            ExtendedFab(
                icon = Res.drawable.ic_plus,
                text = stringResource(Res.string.calendar_toolbar_new_event),
                onClick = { actions.onNewEvent(newEventStartOn(uiState.date, uiState.today, now, familyZone)) },
                modifier = Modifier.align(Alignment.BottomEnd).padding(NhaSpacing.space4).testTag("calendar-fab"),
            )
        }
    }
    CalendarFilterSheet(
        state = filterSheet,
        members = uiState.members,
        filter = uiState.filter,
        takingPart = uiState.takingPart,
        onToggleMember = actions.onToggleMember,
        onShowAll = actions.onShowAll,
        onTakingPartChange = actions.onTakingPartChange,
    )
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

/** The people action, opening "Whose events", with a dot while a filter is on. */
@Composable
private fun PeopleAction(
    filterOn: Boolean,
    onClick: () -> Unit,
) {
    val whose = stringResource(Res.string.calendar_filter_members)
    val label = if (filterOn) "$whose, ${stringResource(Res.string.calendar_filter_mobile_filter_on)}" else whose
    Box {
        IconButton(
            icon = Res.drawable.ic_users,
            contentDescription = label,
            onClick = onClick,
            modifier = Modifier.testTag("calendar-filter"),
        )
        if (filterOn) {
            Dot(
                modifier =
                    Modifier
                        .align(
                            Alignment.TopEnd,
                        ).padding(top = NhaSpacing.space2Point5, end = NhaSpacing.space2Point5)
                        .testTag("calendar-filter-dot"),
            )
        }
    }
}

@Composable
private fun ViewSwitch(
    view: CalendarView,
    onViewChange: (CalendarView) -> Unit,
) {
    val labels =
        mapOf(
            CalendarView.Month to stringResource(Res.string.calendar_views_month),
            CalendarView.Week to stringResource(Res.string.calendar_views_week),
            CalendarView.Day to stringResource(Res.string.calendar_views_day),
            CalendarView.List to stringResource(Res.string.calendar_views_list),
        )
    SegmentedControl(
        options = CalendarView.entries,
        selected = view,
        onSelectedChange = onViewChange,
        optionLabel = { labels.getValue(it) },
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2),
    )
}

/** The calendar's occurrences failed to load, with "Try again". */
@Composable
internal fun CalendarLoadFailed(
    onRetry: suspend () -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    Alert(
        title = stringResource(Res.string.calendar_load_failed),
        text = stringResource(Res.string.calendar_load_failed_hint),
        variant = AlertVariant.Danger,
        modifier = modifier.fillMaxWidth(),
        action = {
            Button(
                text = stringResource(Res.string.calendar_states_try_again),
                onClick = { scope.launch { onRetry() } },
                variant = ButtonVariant.Secondary,
            )
        },
    )
}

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
