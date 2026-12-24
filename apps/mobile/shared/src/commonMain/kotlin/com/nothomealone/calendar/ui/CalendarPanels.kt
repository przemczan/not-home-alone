package com.nothomealone.calendar.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.ui.components.birthdayAhead
import com.nothomealone.calendar.ui.components.eventBar
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.calendar.ui.components.viewEventDetails
import com.nothomealone.calendar.ui.components.viewEventEnd
import com.nothomealone.calendar.ui.components.viewEventTitle
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.EVENT_TITLE_MAX_LENGTH
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_birthdays_screen_title
import com.nothomealone.resources.calendar_feed_open
import com.nothomealone.resources.calendar_filter_everyone
import com.nothomealone.resources.calendar_filter_members
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.calendar_outside_none_yet
import com.nothomealone.resources.calendar_outside_not_searched
import com.nothomealone.resources.calendar_outside_only_with_everyone
import com.nothomealone.resources.calendar_outside_open_hint
import com.nothomealone.resources.calendar_outside_phone_calendar_hint
import com.nothomealone.resources.calendar_outside_title
import com.nothomealone.resources.calendar_reminders_settings_title
import com.nothomealone.resources.calendar_screens_add_to
import com.nothomealone.resources.calendar_screens_add_typed
import com.nothomealone.resources.calendar_screens_agenda
import com.nothomealone.resources.calendar_screens_find
import com.nothomealone.resources.calendar_screens_find_or_add
import com.nothomealone.resources.calendar_screens_go_to_date
import com.nothomealone.resources.calendar_screens_mine
import com.nothomealone.resources.calendar_screens_no_match
import com.nothomealone.resources.calendar_screens_off
import com.nothomealone.resources.calendar_screens_offline_field
import com.nothomealone.resources.calendar_screens_on
import com.nothomealone.resources.calendar_screens_search_failed
import com.nothomealone.resources.calendar_screens_searching
import com.nothomealone.resources.calendar_toolbar_new_event
import com.nothomealone.resources.calendar_toolbar_today
import com.nothomealone.resources.calendar_views_day
import com.nothomealone.resources.calendar_views_month
import com.nothomealone.resources.calendar_views_week
import com.nothomealone.resources.calendar_zone_show_family_time
import com.nothomealone.resources.calendar_zone_times_in
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_calendar_days
import com.nothomealone.resources.ic_columns_3
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rows_3
import com.nothomealone.resources.ic_rss
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.dateTimePanel
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource

/** The calendar's own panels, beside what the dock's field finds. */
internal sealed interface CalendarPanel {
    data object Options : CalendarPanel

    data object GoToDate : CalendarPanel

    /** Those of [day] that don't fit on its hours. */
    data class More(
        val day: LocalDate,
        val events: List<ViewEvent>,
    ) : CalendarPanel
}

/** The calendar's dock: its field finds an event or, with edit, adds the one typed to the picked day, which waits while offline. */
@Composable
internal fun CalendarDock(
    dock: DockState,
    input: ViewInput,
    find: FindText,
    actions: CalendarActions,
    snackbar: SnackbarHostState,
    onOptions: () -> Unit,
    onNewEvent: () -> Unit,
    panel: DockPanel?,
) {
    val state = input.uiState
    val mayEdit = state.permissions.mayEdit
    val day = shortDayAndMonth(state.date, state.today)
    val waitsForConnection = mayEdit && state.offline
    MainScreenDock(
        state = dock,
        snackbar = snackbar,
        panel = panel,
        nextStep =
            if (state.date == state.today) {
                null
            } else {
                DockNextStep(stringResource(Res.string.calendar_toolbar_today), Res.drawable.ic_calendar, actions.onToday)
            },
    ) {
        if (state.events is LoadState.Error) {
            TryAgainRow(actions.onRefresh, onOptions)
        } else {
            DockFieldRow(
                state = find.input,
                onFocus = find::reopen,
                placeholder =
                    when {
                        waitsForConnection -> stringResource(Res.string.calendar_screens_offline_field)
                        mayEdit -> stringResource(Res.string.calendar_screens_add_to, day)
                        else -> stringResource(Res.string.calendar_screens_find)
                    },
                sendLabel = stringResource(Res.string.calendar_screens_add_to, day),
                onSend = if (mayEdit) ({ title -> addTyped(title, find, actions) }) else null,
                onOptions = onOptions,
                fullForm = if (mayEdit) DockAction(stringResource(Res.string.calendar_toolbar_new_event), onClick = onNewEvent) else null,
                enabled = !waitsForConnection,
                maxLength = EVENT_TITLE_MAX_LENGTH,
            )
        }
    }
}

private fun addTyped(
    title: String,
    find: FindText,
    actions: CalendarActions,
) {
    find.clear()
    actions.onAdd(title)
}

/** The panel [open] names, or what the field finds while the member types. */
@Composable
internal fun calendarPanel(
    open: CalendarPanel?,
    onOpen: (CalendarPanel) -> Unit,
    onClose: () -> Unit,
    input: ViewInput,
    find: FindText,
    found: @Composable () -> EventsFound,
    options: @Composable () -> CalendarOptions,
    actions: CalendarActions,
): DockPanel? =
    when {
        open is CalendarPanel.Options -> {
            optionsPanel(
                input.uiState,
                options(),
                actions,
                onGoToDate = { onOpen(CalendarPanel.GoToDate) },
                onClose,
            )
        }

        open is CalendarPanel.GoToDate -> {
            goToDatePanel(input.uiState, actions, onBack = { onOpen(CalendarPanel.Options) }, onClose)
        }

        open is CalendarPanel.More -> {
            morePanel(open, input, actions, onClose)
        }

        find.open -> {
            foundPanel(find, found(), input, actions)
        }

        else -> {
            null
        }
    }

@Composable
private fun optionsPanel(
    state: CalendarUiState,
    options: CalendarOptions,
    actions: CalendarActions,
    onGoToDate: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.calendar_name)
    return DockPanel(key = "calendar-options", title = title, onClose = onClose) {
        PanelTitle(title)
        OptionTiles(
            CalendarView.entries.map { view ->
                val (label, icon) = view.nameAndIcon()
                OptionTile(stringResource(label), icon, selected = view == state.view, onClick = closeThen { actions.onViewChange(view) })
            },
        )
        PanelLabel(stringResource(Res.string.calendar_filter_members))
        WhoseEvents(state, actions)
        if (state.filterOn) PanelHint(stringResource(Res.string.calendar_outside_only_with_everyone))
        if (state.zone.differs) {
            OptionSwitchRow(
                text = stringResource(Res.string.calendar_zone_show_family_time),
                icon = Res.drawable.ic_globe,
                checked = state.zone.familyTime,
                onCheckedChange = actions.onFamilyTimeChange,
                supporting = stringResource(Res.string.calendar_zone_times_in, state.zone.shownName),
            )
        }
        OptionRow(
            text = stringResource(Res.string.calendar_screens_go_to_date),
            icon = Res.drawable.ic_calendar,
            onClick = closeThen(onGoToDate),
        )
        OptionRow(
            text = stringResource(Res.string.calendar_birthdays_screen_title),
            icon = Res.drawable.ic_cake,
            onClick = closeThen(actions.onUpcomingBirthdays),
            value = options.nextBirthday?.let { birthdayAhead(it, state.today) },
        )
        OptionRow(
            text = stringResource(Res.string.calendar_reminders_settings_title),
            icon = Res.drawable.ic_bell,
            onClick = closeThen(actions.onReminders),
            value = options.reminders?.let { reminderSettingText(it.timed) },
        )
        // With view only there is nothing to do there while the family has none.
        if (state.permissions.mayEdit || (options.outsideCalendars ?: 0) > 0) {
            OptionRow(
                text = stringResource(Res.string.calendar_outside_title),
                icon = Res.drawable.ic_rss,
                onClick = closeThen(actions.onOutsideCalendars),
                supporting = stringResource(Res.string.calendar_outside_open_hint),
                value =
                    options.outsideCalendars?.let { count ->
                        if (count == 0) stringResource(Res.string.calendar_outside_none_yet) else count.toString()
                    },
            )
        }
        OptionRow(
            text = stringResource(Res.string.calendar_feed_open),
            icon = Res.drawable.ic_smartphone,
            onClick = closeThen(actions.onPhoneCalendar),
            supporting = stringResource(Res.string.calendar_outside_phone_calendar_hint),
            value =
                options.phoneCalendar?.let { on ->
                    stringResource(if (on) Res.string.calendar_screens_on else Res.string.calendar_screens_off)
                },
        )
    }
}

/** Any day, months away too, which the view then shows. */
@Composable
private fun goToDatePanel(
    state: CalendarUiState,
    actions: CalendarActions,
    onBack: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    dateTimePanel(
        key = "calendar-go-to-date",
        title = stringResource(Res.string.calendar_screens_go_to_date),
        date = state.date,
        time = null,
        today = state.today,
        onSet = { date, _ ->
            onClose()
            actions.onDatePick(date)
        },
        onClose = onBack,
    )

private fun CalendarView.nameAndIcon() =
    when (this) {
        CalendarView.Agenda -> Res.string.calendar_screens_agenda to Res.drawable.ic_list
        CalendarView.Day -> Res.string.calendar_views_day to Res.drawable.ic_rows_3
        CalendarView.Week -> Res.string.calendar_views_week to Res.drawable.ic_columns_3
        CalendarView.Month -> Res.string.calendar_views_month to Res.drawable.ic_calendar_days
    }

/** Everyone's events, the member's own, or some members'; the last two narrow each other. */
@Composable
private fun WhoseEvents(
    state: CalendarUiState,
    actions: CalendarActions,
) {
    ChipGroup {
        ChoiceChip(
            text = stringResource(Res.string.calendar_filter_everyone),
            selected = !state.filterOn,
            onSelectedChange = { actions.onShowAll() },
            modifier = Modifier.testTag("calendar-filter-everyone"),
        )
        ChoiceChip(
            text = stringResource(Res.string.calendar_screens_mine),
            selected = state.takingPart,
            onSelectedChange = actions.onTakingPartChange,
            modifier = Modifier.testTag("calendar-filter-mine"),
        )
        state.members.forEach { member ->
            ChoiceChip(
                text = greetingName(member.displayName),
                selected = state.filter.isPicked(member.id),
                onSelectedChange = { actions.onToggleMember(member.id) },
                modifier = Modifier.testTag("calendar-filter-member-${member.id}"),
                leading = {
                    Avatar(member.displayName, memberColor(member.colour), size = AvatarSize.Xs, photoUrl = member.avatarUrl)
                },
            )
        }
    }
}

@Composable
private fun morePanel(
    more: CalendarPanel.More,
    input: ViewInput,
    actions: CalendarActions,
    onClose: () -> Unit,
): DockPanel {
    val title = shortDayAndMonth(more.day, input.uiState.today)
    return DockPanel(key = "calendar-more", title = title, onClose = onClose) {
        val dock = LocalDockState.current
        PanelTitle(title, supporting = countText(more.events.size))
        more.events.forEach { event ->
            DayEventRow(
                event = event,
                day = more.day,
                members = input.members,
                onOpen = { dock.closeThen { actions.onOpenItem(it) } },
            )
        }
    }
}

/** Over the field while the member types: the events found, then adding one of that name when they may. */
@Composable
private fun foundPanel(
    find: FindText,
    found: EventsFound,
    input: ViewInput,
    actions: CalendarActions,
): DockPanel {
    val state = input.uiState
    val mayEdit = state.permissions.mayEdit
    val title = stringResource(if (mayEdit) Res.string.calendar_screens_find_or_add else Res.string.calendar_screens_find)
    val text = find.text
    // The view model hears of the text just after the field does.
    val current = found.text == text
    return DockPanel(key = "calendar-found", title = title, onClose = find::close, keepsTyping = true) {
        val dock = LocalDockState.current
        found.events.take(FOUND_SHOWN).forEach { event ->
            FoundEventRow(event, input.members, today = state.today, onOpen = {
                find.clear()
                dock.closeThen { actions.onOpenItem(event) }
            })
        }
        when {
            !current || found.server == SearchState.Searching -> {
                if (found.events.size < FOUND_SHOWN) PanelText(stringResource(Res.string.calendar_screens_searching))
            }

            found.server == SearchState.Failed -> {
                PanelText(stringResource(Res.string.calendar_screens_search_failed))
            }

            found.events.isEmpty() && !mayEdit -> {
                NoMatchText(stringResource(Res.string.calendar_screens_no_match))
            }
        }
        if (current && found.server != SearchState.Searching && found.events.isEmpty()) {
            PanelHint(stringResource(Res.string.calendar_outside_not_searched))
        }
        if (mayEdit) {
            OptionRow(
                text = stringResource(Res.string.calendar_screens_add_typed, text, shortDayAndMonth(state.date, state.today)),
                icon = Res.drawable.ic_plus,
                onClick = { addTyped(text, find, actions) },
                modifier = Modifier.testTag("calendar-add-typed"),
            )
        }
    }
}

/** An event found, on whatever day: its day leads the line under its title. */
@Composable
private fun FoundEventRow(
    event: ViewEvent,
    members: Map<String, Member>,
    today: LocalDate,
    onOpen: () -> Unit,
) {
    ScreenRow(
        title = viewEventTitle(event),
        supporting =
            listOf(shortDayAndMonth(event.start.date, today), viewEventDetails(event, members))
                .filter(String::isNotEmpty)
                .joinToString(" · "),
        lead = {
            if (event.allDay) {
                LeadTile(if (event.birthday) Res.drawable.ic_cake else Res.drawable.ic_calendar)
            } else {
                LeadTime(start = clockText(event.start.time), end = viewEventEnd(event, event.start.date))
            }
        },
        bar = eventBar(event),
        onClick = onOpen,
        modifier = Modifier.testTag("calendar-found-${event.key}"),
    )
}
