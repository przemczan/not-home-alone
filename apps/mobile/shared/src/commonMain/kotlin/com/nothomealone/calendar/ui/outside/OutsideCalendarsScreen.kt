package com.nothomealone.calendar.ui.outside

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.OUTSIDE_CALENDARS_MAX
import com.nothomealone.calendar.data.OutsideCalendar
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_outside_add
import com.nothomealone.resources.calendar_outside_empty_text
import com.nothomealone.resources.calendar_outside_empty_title
import com.nothomealone.resources.calendar_outside_empty_view_text
import com.nothomealone.resources.calendar_outside_empty_view_title
import com.nothomealone.resources.calendar_outside_find
import com.nothomealone.resources.calendar_outside_getting
import com.nothomealone.resources.calendar_outside_getting_events
import com.nothomealone.resources.calendar_outside_go_to_calendar
import com.nothomealone.resources.calendar_outside_hidden
import com.nothomealone.resources.calendar_outside_hidden_updated
import com.nothomealone.resources.calendar_outside_last_updated
import com.nothomealone.resources.calendar_outside_load_failed
import com.nothomealone.resources.calendar_outside_no_events_yet
import com.nothomealone.resources.calendar_outside_no_match
import com.nothomealone.resources.calendar_outside_not_updated_yet
import com.nothomealone.resources.calendar_outside_offline_add
import com.nothomealone.resources.calendar_outside_only_you
import com.nothomealone.resources.calendar_outside_shared_with_family
import com.nothomealone.resources.calendar_outside_title
import com.nothomealone.resources.calendar_outside_updated
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rss
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.foldForSearch
import com.nothomealone.text.isFoundBy
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OutsideMark
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.SpinnerSize
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.foundPanel
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The outside calendars, pushed from the calendar's options or from an outside event, with [calendarId] open:
 * [OutsideCalendarsContent] wired to [viewModel], its notices shown as snackbars.
 */
@Composable
fun OutsideCalendarsScreen(
    navigator: ShellNavigator,
    calendarId: String? = null,
    viewModel: OutsideCalendarsViewModel = koinViewModel { parametersOf(calendarId) },
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    // "today at 09:12" moves on at midnight.
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val snackbar = rememberSnackbarHostState()
    val timeZone = remember { deviceTimeZone() }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice -> launch { snackbar.show(noticeText(notice, timeZone)) } }
    }
    OutsideCalendarsContent(
        uiState = uiState,
        snackbar = snackbar,
        now = now,
        timeZone = timeZone,
        onBack = navigator::back,
        onRefresh = viewModel::refresh,
        onGoToCalendar = { navigator.openModule(ModuleKeys.CALENDAR) },
        actions = panelActions(viewModel),
    )
}

internal fun panelActions(viewModel: OutsideCalendarsViewModel): OutsideCalendarsPanelActions =
    OutsideCalendarsPanelActions(
        onOpen = viewModel::onOpen,
        onOpenForm = viewModel::onOpenForm,
        onClose = viewModel::onClose,
        onShownChange = viewModel::onShownChange,
        onRefreshCalendar = viewModel::onRefreshCalendar,
        onRemove = viewModel::onRemove,
        onShare = viewModel::onShare,
        onSend = viewModel::onSend,
    )

/**
 * The list as drawn from [uiState]: the shared calendars, then the member's own, those that didn't update first. With
 * edit the wide button adds one, never typed in the dock, as a link is a secret; with view only, or with as many as a
 * family can have, the field finds one. Times are in [timeZone].
 */
@Composable
internal fun OutsideCalendarsContent(
    uiState: OutsideCalendarsUiState,
    actions: OutsideCalendarsPanelActions,
    snackbar: SnackbarHostState,
    now: Instant,
    timeZone: TimeZone,
    onBack: () -> Unit = {},
    onRefresh: suspend () -> Unit = {},
    onGoToCalendar: () -> Unit = {},
) {
    val find = rememberFindText()
    ScreenLayout(
        title = stringResource(Res.string.calendar_outside_title),
        status =
            loadedStatus(uiState.calendars, uiState.offline, timeZone, Res.string.calendar_outside_getting) { calendarsStatus(it) },
        onBack = onBack,
        dock = { dock ->
            val panel = outsideCalendarsPanel(uiState, actions, now, timeZone)
            Dock(
                state = dock,
                snackbar = snackbar,
                panel = screenPanel { panel ?: if (find.open) foundCalendarsPanel(find, uiState, actions) else null },
            ) { OutsideCalendarsRow(uiState, find, actions, onRefresh, onGoToCalendar) }
        },
    ) { padding ->
        RefreshableLists(onRefresh = onRefresh) {
            when (val calendars = uiState.calendars) {
                LoadState.Loading -> {
                    ScreenLoading(padding)
                }

                is LoadState.Error -> {
                    ScreenMessage(
                        icon = Res.drawable.ic_cloud_off,
                        title = stringResource(Res.string.calendar_outside_load_failed),
                        text = stringResource(loadErrorReason(calendars.cause)),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    if (calendars.data.isEmpty()) {
                        NoCalendars(uiState.permissions.mayEdit, padding)
                    } else {
                        CalendarList(calendars.data, now, timeZone, padding) { actions.onOpen(OutsideCalendarsPanel.Calendar(it.id)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun OutsideCalendarsRow(
    uiState: OutsideCalendarsUiState,
    find: FindText,
    actions: OutsideCalendarsPanelActions,
    onRefresh: suspend () -> Unit,
    onGoToCalendar: () -> Unit,
) {
    val calendars = (uiState.calendars as? LoadState.Content)?.data
    val mayAdd = uiState.permissions.mayEdit && (calendars == null || calendars.size < OUTSIDE_CALENDARS_MAX)
    when {
        uiState.calendars is LoadState.Error -> {
            TryAgainRow(onRefresh)
        }

        mayAdd && uiState.offline -> {
            DockFieldRow(state = find.input, placeholder = stringResource(Res.string.calendar_outside_offline_add), enabled = false)
        }

        mayAdd -> {
            DockButtonRow(
                text = stringResource(Res.string.calendar_outside_add),
                icon = Res.drawable.ic_plus,
                onClick = { actions.onOpenForm(OutsideCalendarFormKind.Add) },
                // Greyed until it is known that there is room for another.
                enabled = calendars != null,
                modifier = Modifier.testTag("outside-calendars-add"),
            )
        }

        calendars?.isEmpty() == true -> {
            DockButtonRow(
                text = stringResource(Res.string.calendar_outside_go_to_calendar),
                icon = Res.drawable.ic_calendar,
                onClick = onGoToCalendar,
                main = false,
            )
        }

        else -> {
            DockFieldRow(state = find.input, onFocus = find::reopen, placeholder = stringResource(Res.string.calendar_outside_find))
        }
    }
}

@Composable
private fun foundCalendarsPanel(
    find: FindText,
    uiState: OutsideCalendarsUiState,
    actions: OutsideCalendarsPanelActions,
): DockPanel =
    foundPanel(
        key = "outside-calendars-found",
        title = stringResource(Res.string.calendar_outside_find),
        find = find,
        found = (uiState.calendars as? LoadState.Content)?.data.orEmpty().filter { it.name.isFoundBy(find.text) },
        noMatch = stringResource(Res.string.calendar_outside_no_match),
        onPick = { actions.onOpen(OutsideCalendarsPanel.Calendar(it.id)) },
    ) { calendar, onClick ->
        ScreenRow(title = calendar.name, lead = { OutsideMark(memberColor(calendar.colour)) }, wrap = largeText, onClick = onClick)
    }

@Composable
private fun NoCalendars(
    mayEdit: Boolean,
    padding: PaddingValues,
) = ScreenMessage(
    icon = Res.drawable.ic_rss,
    title = stringResource(if (mayEdit) Res.string.calendar_outside_empty_title else Res.string.calendar_outside_empty_view_title),
    text = stringResource(if (mayEdit) Res.string.calendar_outside_empty_text else Res.string.calendar_outside_empty_view_text),
    padding = padding,
)

@Composable
private fun CalendarList(
    calendars: List<OutsideCalendar>,
    now: Instant,
    timeZone: TimeZone,
    padding: PaddingValues,
    onOpen: (OutsideCalendar) -> Unit,
) {
    val ordered = calendars.sortedWith(compareBy({ it.error == null }, { foldForSearch(it.name) }))
    val (own, shared) = ordered.partition { it.private }
    LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = padding) {
        if (shared.isNotEmpty()) item(key = "shared") { SectionTitle(stringResource(Res.string.calendar_outside_shared_with_family)) }
        items(shared, key = { it.id }) { CalendarRow(it, now, timeZone, onClick = { onOpen(it) }) }
        if (own.isNotEmpty()) {
            item(key = "own") { SectionTitle(stringResource(Res.string.calendar_outside_only_you), icon = Res.drawable.ic_lock) }
        }
        items(own, key = { it.id }) { CalendarRow(it, now, timeZone, onClick = { onOpen(it) }) }
    }
}

@Composable
private fun CalendarRow(
    calendar: OutsideCalendar,
    now: Instant,
    timeZone: TimeZone,
    onClick: () -> Unit,
) {
    val updated = calendar.lastUpdatedAt?.let { updatedWhen(it, now, timeZone) }
    val error = calendar.error.takeUnless { calendar.refreshing }
    ScreenRow(
        title = calendar.name,
        supporting =
            when {
                calendar.refreshing -> stringResource(Res.string.calendar_outside_getting_events)
                error != null -> stringResource(errorTitle(error))
                updated == null -> stringResource(Res.string.calendar_outside_not_updated_yet)
                calendar.hidden -> stringResource(Res.string.calendar_outside_hidden_updated, updated)
                else -> stringResource(Res.string.calendar_outside_updated, updated)
            },
        supportingLead =
            when {
                calendar.refreshing -> ({ Spinner(size = SpinnerSize.Small, contentDescription = null) })
                error != null -> ({ ErrorIcon() })
                else -> null
            },
        detail =
            when {
                error == null -> null
                updated == null -> stringResource(Res.string.calendar_outside_no_events_yet)
                else -> stringResource(Res.string.calendar_outside_last_updated, updated)
            },
        emphasis = if (error != null) RowEmphasis.Wrong else RowEmphasis.Plain,
        lead = { OutsideMark(memberColor(calendar.colour)) },
        trailing =
            if (calendar.hidden) {
                {
                    Icon(
                        icon = Res.drawable.ic_eye_off,
                        contentDescription = stringResource(Res.string.calendar_outside_hidden),
                        size = NhaSpacing.space5,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
            } else {
                null
            },
        wrap = true,
        onClick = onClick,
    )
}

@Composable
private fun ErrorIcon() =
    Icon(Res.drawable.ic_circle_alert, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.destructiveText)
