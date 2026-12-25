package com.nothomealone.calendar.ui.birthdays

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.CalendarRemindersRoute
import com.nothomealone.calendar.data.EventCategory
import com.nothomealone.calendar.data.UpcomingBirthday
import com.nothomealone.calendar.ui.components.BirthdayRow
import com.nothomealone.calendar.ui.components.birthdayAhead
import com.nothomealone.calendar.ui.components.birthdayName
import com.nothomealone.calendar.ui.components.birthdayTag
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.calendar.ui.event.EventFormRequest
import com.nothomealone.calendar.ui.event.eventPanel
import com.nothomealone.calendar.ui.event.rememberEventPanelsState
import com.nothomealone.calendar.ui.openMemberProfile
import com.nothomealone.calendar.view.BirthdayMonth
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_add
import com.nothomealone.resources.calendar_birthdays_mobile_none_hint
import com.nothomealone.resources.calendar_birthdays_screen_add_typed
import com.nothomealone.resources.calendar_birthdays_screen_empty_text
import com.nothomealone.resources.calendar_birthdays_screen_empty_title
import com.nothomealone.resources.calendar_birthdays_screen_find
import com.nothomealone.resources.calendar_birthdays_screen_find_or_add
import com.nothomealone.resources.calendar_birthdays_screen_getting
import com.nothomealone.resources.calendar_birthdays_screen_load_failed
import com.nothomealone.resources.calendar_birthdays_screen_next
import com.nothomealone.resources.calendar_birthdays_screen_next_today
import com.nothomealone.resources.calendar_birthdays_screen_no_match
import com.nothomealone.resources.calendar_birthdays_screen_none_status
import com.nothomealone.resources.calendar_birthdays_screen_remind
import com.nothomealone.resources.calendar_birthdays_screen_sources
import com.nothomealone.resources.calendar_birthdays_screen_title
import com.nothomealone.resources.calendar_birthdays_screen_whose
import com.nothomealone.resources.calendar_screens_offline_field
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_plus
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.isFoundBy
import com.nothomealone.text.monthTitle
import com.nothomealone.text.standaloneMonthName
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Upcoming birthdays, pushed from Today's options and the calendar's: [UpcomingBirthdaysContent] wired to
 * [viewModel], with the event panels it opens. A profile birthday opens the member's profile, where it is
 * changed; a Birthday event its panel at that occurrence.
 */
@Composable
fun UpcomingBirthdaysScreen(
    navigator: ShellNavigator,
    viewModel: UpcomingBirthdaysViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val eventPanels = rememberEventPanelsState()
    val snackbar = rememberSnackbarHostState()
    UpcomingBirthdaysContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            BirthdaysActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onOpen = { birthday ->
                    when (birthday) {
                        is UpcomingBirthday.Profile -> {
                            openMemberProfile(navigator, birthday.memberId, uiState.permissions.memberId)
                        }

                        is UpcomingBirthday.Event -> {
                            eventPanels.open(ViewTarget.Event(birthday.eventId, birthday.occurrence))
                        }
                    }
                },
                onAdd = { name -> eventPanels.startForm(EventFormRequest.New(category = EventCategory.Birthday, title = name)) },
                onReminders = { navigator.push(CalendarRemindersRoute) },
            ),
        eventPanel = { eventPanel(eventPanels, shownZone = viewModel.zone, navigator = navigator, snackbar = snackbar) },
    )
}

/** What the screen's controls do: [UpcomingBirthdaysScreen] wires them; tests pass those they follow. */
internal class BirthdaysActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (UpcomingBirthday) -> Unit = {},
    /** The form of a new birthday, with the name typed so far. */
    val onAdd: (String) -> Unit = {},
    val onReminders: () -> Unit = {},
)

/**
 * Upcoming birthdays as drawn from [uiState]: those of the 12 months from today, under their month. The dock's field
 * finds one or, with edit, starts a new one of the name typed. A panel an event opens ([eventPanel]) goes before the
 * screen's own.
 */
@Composable
internal fun UpcomingBirthdaysContent(
    uiState: UpcomingBirthdaysUiState,
    actions: BirthdaysActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    eventPanel: @Composable () -> DockPanel? = { null },
) {
    val find = rememberFindText()
    var options by remember { mutableStateOf(false) }
    ScreenLayout(
        title = stringResource(Res.string.calendar_birthdays_screen_title),
        status = birthdaysStatus(uiState),
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                panel =
                    screenPanel {
                        eventPanel() ?: when {
                            options -> optionsPanel(uiState, actions, onClose = { options = false })
                            find.open -> foundPanel(find, uiState, actions)
                            else -> null
                        }
                    },
            ) {
                BirthdaysDockRow(uiState, find, actions, onOptions = { options = true })
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { BirthdaysBody(uiState, actions, padding) }
    }
}

@Composable
private fun birthdaysStatus(uiState: UpcomingBirthdaysUiState): ScreenStatus =
    loadedStatus(uiState.months, uiState.offline, uiState.zone, Res.string.calendar_birthdays_screen_getting) { months ->
        val next = months.firstOrNull()?.birthdays?.firstOrNull()
        val today = uiState.today
        ScreenStatus(
            if (next == null || today == null) {
                stringResource(Res.string.calendar_birthdays_screen_none_status)
            } else {
                birthdayAhead(next, today)?.let { stringResource(Res.string.calendar_birthdays_screen_next, it) }
                    ?: stringResource(Res.string.calendar_birthdays_screen_next_today, birthdayName(next))
            },
        )
    }

@Composable
private fun BirthdaysDockRow(
    uiState: UpcomingBirthdaysUiState,
    find: FindText,
    actions: BirthdaysActions,
    onOptions: () -> Unit,
) {
    if (uiState.months is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
        return
    }
    val mayEdit = uiState.permissions.mayEdit
    val waitsForConnection = mayEdit && uiState.offline
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder =
            stringResource(
                when {
                    waitsForConnection -> Res.string.calendar_screens_offline_field
                    !mayEdit -> Res.string.calendar_birthdays_screen_find
                    uiState.none -> Res.string.calendar_birthdays_screen_whose
                    else -> Res.string.calendar_birthdays_screen_find_or_add
                },
            ),
        sendLabel = stringResource(Res.string.calendar_birthdays_add),
        onSend = if (mayEdit) ({ name -> addTyped(name, find, actions) }) else null,
        onOptions = onOptions,
        fullForm = if (mayEdit) DockAction(stringResource(Res.string.calendar_birthdays_add)) { actions.onAdd("") } else null,
        enabled = !waitsForConnection,
        maxLength = EVENT_TITLE_MAX_LENGTH,
    )
}

private fun addTyped(
    name: String,
    find: FindText,
    actions: BirthdaysActions,
) {
    find.clear()
    actions.onAdd(name.trim())
}

@Composable
private fun BirthdaysBody(
    uiState: UpcomingBirthdaysUiState,
    actions: BirthdaysActions,
    padding: PaddingValues,
) {
    val today = uiState.today
    when (val months = uiState.months) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_cake,
                title = stringResource(Res.string.calendar_birthdays_screen_load_failed),
                text = stringResource(loadErrorReason(months.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (today == null || uiState.none) {
                ScreenMessage(
                    icon = Res.drawable.ic_cake,
                    title = stringResource(Res.string.calendar_birthdays_screen_empty_title),
                    text =
                        stringResource(
                            if (uiState.permissions.mayEdit) {
                                Res.string.calendar_birthdays_screen_empty_text
                            } else {
                                Res.string.calendar_birthdays_mobile_none_hint
                            },
                        ),
                    padding = padding,
                )
            } else {
                BirthdayMonths(months.data, today, uiState, actions.onOpen, padding)
            }
        }
    }
}

@Composable
private fun BirthdayMonths(
    months: List<BirthdayMonth>,
    today: LocalDate,
    uiState: UpcomingBirthdaysUiState,
    onOpen: (UpcomingBirthday) -> Unit,
    padding: PaddingValues,
) {
    LazyColumn(modifier = Modifier.fillMaxSize().testTag("birthdays-list"), contentPadding = padding) {
        months.forEach { month ->
            item(key = "${month.year}-${month.month}") {
                SectionTitle(
                    title =
                        if (month.year == today.year) {
                            stringResource(standaloneMonthName(month.month))
                        } else {
                            monthTitle(month.year, month.month)
                        },
                    modifier = Modifier.testTag("birthdays-month-${month.year}-${month.month.number}"),
                )
            }
            items(month.birthdays, key = ::birthdayTag) { BirthdayRow(it, today, uiState.memberOf(it), onOpen) }
        }
    }
}

private fun UpcomingBirthdaysUiState.memberOf(birthday: UpcomingBirthday): Member? =
    (birthday as? UpcomingBirthday.Profile)?.let { members[it.memberId] }

@Composable
private fun optionsPanel(
    uiState: UpcomingBirthdaysUiState,
    actions: BirthdaysActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.calendar_birthdays_screen_title)
    return DockPanel(key = "birthdays-options", title = title, onClose = onClose) {
        PanelTitle(title, supporting = stringResource(Res.string.calendar_birthdays_screen_sources))
        OptionRow(
            text = stringResource(Res.string.calendar_birthdays_screen_remind),
            icon = Res.drawable.ic_bell,
            value = uiState.reminders?.let { reminderSettingText(it.birthdays) },
            onClick = closeThen(actions.onReminders),
        )
    }
}

/** Over the field while the member types: the birthdays of that name, then a new one when they may add it. */
@Composable
private fun foundPanel(
    find: FindText,
    uiState: UpcomingBirthdaysUiState,
    actions: BirthdaysActions,
): DockPanel {
    val mayEdit = uiState.permissions.mayEdit
    val text = find.text
    val found = uiState.all.filter { birthdayName(it).isFoundBy(text) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "birthdays-found",
        title =
            stringResource(
                if (mayEdit) Res.string.calendar_birthdays_screen_find_or_add else Res.string.calendar_birthdays_screen_find,
            ),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        uiState.today?.let { today ->
            found.forEach { birthday ->
                BirthdayRow(birthday, today, uiState.memberOf(birthday), onClick = {
                    find.clear()
                    dock.closeThen { actions.onOpen(it) }
                })
            }
        }
        if (mayEdit) {
            OptionRow(
                text = stringResource(Res.string.calendar_birthdays_screen_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = closeThen { addTyped(text, find, actions) },
                modifier = Modifier.testTag("birthdays-add-typed"),
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.calendar_birthdays_screen_no_match))
        }
    }
}
