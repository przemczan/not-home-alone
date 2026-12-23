package com.nothomealone.calendar.ui

import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import com.nothomealone.calendar.ui.components.AllDayEventRow
import com.nothomealone.calendar.ui.components.TimeGrid
import com.nothomealone.calendar.ui.components.TimeGridActions
import com.nothomealone.calendar.ui.components.TimedEventRow
import com.nothomealone.calendar.ui.components.eventColour
import com.nothomealone.calendar.ui.components.shortWeek
import com.nothomealone.calendar.ui.components.weekGutter
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.ListDay
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.dayAfter
import com.nothomealone.calendar.view.dotsByDay
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.calendar.view.listDaysOf
import com.nothomealone.calendar.view.timedBlocksOn
import com.nothomealone.calendar.view.visibleRange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_empty_body
import com.nothomealone.resources.calendar_screens_empty_text
import com.nothomealone.resources.calendar_screens_empty_title
import com.nothomealone.resources.calendar_screens_events
import com.nothomealone.resources.calendar_screens_load_failed
import com.nothomealone.resources.calendar_screens_more_on
import com.nothomealone.resources.calendar_screens_next_day
import com.nothomealone.resources.calendar_screens_next_month
import com.nothomealone.resources.calendar_screens_next_week
import com.nothomealone.resources.calendar_screens_nothing_planned
import com.nothomealone.resources.calendar_screens_previous_day
import com.nothomealone.resources.calendar_screens_previous_month
import com.nothomealone.resources.calendar_screens_previous_week
import com.nothomealone.resources.calendar_screens_show_month
import com.nothomealone.resources.calendar_screens_show_week
import com.nothomealone.resources.calendar_screens_today
import com.nothomealone.resources.ic_calendar_days
import com.nothomealone.resources.ic_calendar_plus
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.dayHeading
import com.nothomealone.text.shortDay
import com.nothomealone.ui.components.DateGrid
import com.nothomealone.ui.components.DateGridDay
import com.nothomealone.ui.components.DateGridHandle
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

private const val MINUTES_IN_HOUR = 60

/** A day of the agenda with more than one more than this shows only as many, then "12 more", which opens the day. */
private const val AGENDA_DAY_ROWS = 6

/** How long a day stays on top of the scrolled agenda before the dates pick it, so a fling doesn't pick each it passes. */
private const val FOLLOW_AFTER_MILLIS = 100L

/** What a view draws: the state's items, members by id, and now on the shown zone's clock. */
internal class ViewInput(
    val uiState: CalendarUiState,
    val events: List<ViewEvent>,
    val members: Map<String, Member>,
    val now: LocalDateTime,
)

private fun ViewRange.days(): List<LocalDate> = generateSequence(from, ::dayAfter).takeWhile { it <= to }.toList()

/**
 * The dates over the calendar: the picked day's week, or its whole month, with a dot per member who has something on.
 * The handle under them pulls the month open and shut. The Week's stand over its hours, which say who is busy, so
 * they have neither, and a tap on one opens that day. Screen readers step with actions, as a swipe does.
 */
@Composable
internal fun CalendarDates(
    input: ViewInput,
    actions: CalendarActions,
) {
    val state = input.uiState
    val month = state.view == CalendarView.Month
    val week = state.view == CalendarView.Week
    val steps = stepActions(state.view, actions.onStep)
    val weekName = shortWeek(state.range.from, state.range.to)
    val dots = dotsByDay(input.events)
    val range = if (month) state.range else visibleRange(CalendarView.Week, state.date)
    val days =
        range.days().map { day ->
            val count = eventsOn(input.events, day).size
            DateGridDay(
                date = day,
                label = "${dayHeading(day)}, ${countText(count)}",
                dots = if (week) emptyList() else dots[day].orEmpty().map { eventColour(it).color },
                outside = month && day.month != state.date.month,
            )
        }
    DateGrid(
        days = days,
        today = state.today,
        picked = state.date,
        onPick = if (week) actions.onOpenDay else actions.onDatePick,
        // The grid brings the room at its sides itself.
        modifier =
            if (week) {
                Modifier
                    .padding(start = weekGutter() - NhaSpacing.space3)
                    // Named, as a screen reader stops only at what has words, and there is no handle to hold the actions.
                    .semantics {
                        contentDescription = weekName
                        customActions = steps
                    }
            } else {
                Modifier
            },
    )
    if (!week) {
        DateGridHandle(
            label = stringResource(if (month) Res.string.calendar_screens_show_week else Res.string.calendar_screens_show_month),
            opens = !month,
            onPull = { open -> if (open != month) actions.onViewChange(if (open) CalendarView.Month else CalendarView.Agenda) },
            modifier = Modifier.testTag("calendar-dates-handle").semantics { customActions = steps },
        )
    }
}

/** To the previous and the next day, week or month, by what a swipe steps in [view]. */
@Composable
private fun stepActions(
    view: CalendarView,
    onStep: (Int) -> Unit,
): List<CustomAccessibilityAction> {
    val (previous, next) =
        when (view) {
            CalendarView.Day -> Res.string.calendar_screens_previous_day to Res.string.calendar_screens_next_day
            CalendarView.Agenda, CalendarView.Week -> Res.string.calendar_screens_previous_week to Res.string.calendar_screens_next_week
            CalendarView.Month -> Res.string.calendar_screens_previous_month to Res.string.calendar_screens_next_month
        }
    return listOf(previous to -1, next to 1).map { (label, steps) ->
        CustomAccessibilityAction(stringResource(label)) {
            onStep(steps)
            true
        }
    }
}

/** "2 events", or "Nothing planned". */
@Composable
internal fun countText(count: Int): String =
    if (count == 0) {
        stringResource(Res.string.calendar_screens_nothing_planned)
    } else {
        pluralStringResource(Res.plurals.calendar_screens_events, count, count)
    }

/** What is under the dates: the agenda, the picked day's rows, or the hours of a day or a week. */
@Composable
internal fun CalendarViewBody(
    input: ViewInput,
    actions: CalendarActions,
    onMore: (LocalDate, List<ViewEvent>) -> Unit,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
    padding: PaddingValues,
) {
    val state = input.uiState
    when {
        state.events == LoadState.Loading -> {
            LoadingRows()
        }

        state.events is LoadState.Error -> {
            CalendarMessage(
                icon = Res.drawable.ic_calendar_days,
                title = stringResource(Res.string.calendar_screens_load_failed),
                text = stringResource(loadErrorReason(state.events.cause)),
                padding = padding,
            )
        }

        state.view == CalendarView.Agenda -> {
            Agenda(input, actions, padding)
        }

        state.view == CalendarView.Month -> {
            val day = ListDay(state.date, eventsOn(input.events, state.date, birthdaysFirst = true))
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                DayRows(day, input, actions, cut = false)
            }
        }

        else -> {
            val week = state.view == CalendarView.Week
            // The Week opens at the hour before now; the Day at its first item, or now.
            val firstHour =
                if (week) {
                    input.now.hour - 1
                } else {
                    timedBlocksOn(input.events, state.date).firstOrNull()?.let { it.startMinute / MINUTES_IN_HOUR } ?: input.now.hour
                }
            key(state.view, state.range) {
                TimeGrid(
                    days = state.range.days(),
                    events = input.events,
                    members = input.members,
                    today = state.today,
                    now = input.now,
                    firstHour = firstHour,
                    actions =
                        TimeGridActions(
                            onEvent = actions.onOpenItem,
                            onMore = { day, events -> if (week) actions.onOpenDay(day) else onMore(day, events) },
                            onEmptySlot = onEmptySlot,
                        ),
                    contentPadding = padding,
                )
            }
        }
    }
}

/** The days with something on, and the picked one: the list goes to a day as it is picked, and picks the one scrolled to. */
@Composable
private fun Agenda(
    input: ViewInput,
    actions: CalendarActions,
    padding: PaddingValues,
) {
    val state = input.uiState
    val planned = listDaysOf(input.events, state.range)
    if (planned.isEmpty()) {
        CalendarMessage(
            icon = Res.drawable.ic_calendar_plus,
            title = stringResource(Res.string.calendar_screens_empty_title),
            text =
                stringResource(
                    if (state.permissions.mayEdit) Res.string.calendar_screens_empty_text else Res.string.calendar_empty_body,
                ),
            padding = padding,
        )
        return
    }
    val days = if (planned.any { it.date == state.date }) planned else (planned + ListDay(state.date, emptyList())).sortedBy { it.date }
    val picked = days.indexOfFirst { it.date == state.date }.coerceAtLeast(0)
    key(state.range) {
        val list = rememberLazyListState(initialFirstVisibleItemIndex = picked)
        PickedDayInStep(list, days, state.date, actions.onDatePick)
        LazyColumn(state = list, modifier = Modifier.fillMaxSize().testTag("calendar-agenda"), contentPadding = padding) {
            items(days, key = { it.date.toString() }) { day -> Column { DayRows(day, input, actions, cut = true) } }
        }
    }
}

/**
 * Keeps [picked] and the agenda's [list] of [days] in step: the list goes to a day picked elsewhere, and the first day
 * in sight is picked as the member scrolls. One of another month waits for the scroll's end, as it starts the list anew.
 */
@Composable
private fun PickedDayInStep(
    list: LazyListState,
    days: List<ListDay>,
    picked: LocalDate,
    onDatePick: (LocalDate) -> Unit,
) {
    val shownDays by rememberUpdatedState(days)
    val pickedNow by rememberUpdatedState(picked)
    val onPick by rememberUpdatedState(onDatePick)
    var scrolledByHand by remember { mutableStateOf(false) }
    var pickedByScroll by remember { mutableStateOf<LocalDate?>(null) }
    LaunchedEffect(picked) {
        if (picked == pickedByScroll) return@LaunchedEffect
        pickedByScroll = null
        scrolledByHand = false
        list.animateScrollToItem(days.indexOfFirst { it.date == picked }.coerceAtLeast(0))
    }
    LaunchedEffect(list) {
        list.interactionSource.interactions
            .filterIsInstance<DragInteraction.Start>()
            .collect { scrolledByHand = true }
    }
    LaunchedEffect(list) {
        snapshotFlow { shownDays.getOrNull(list.firstVisibleItemIndex)?.date }
            .drop(1)
            .filterNotNull()
            .collectLatest { day ->
                delay(FOLLOW_AFTER_MILLIS)
                if (day.month != pickedNow.month) snapshotFlow { list.isScrollInProgress }.first { !it }
                if (scrolledByHand && day != pickedNow) {
                    pickedByScroll = day
                    onPick(day)
                }
            }
    }
}

/** A day's heading over its rows; [cut] to the first of them where other days follow. */
@Composable
private fun DayRows(
    day: ListDay,
    input: ViewInput,
    actions: CalendarActions,
    cut: Boolean,
) {
    val name = shortDay(day.date)
    SectionTitle(title = if (day.date == input.uiState.today) stringResource(Res.string.calendar_screens_today, name) else name)
    if (day.events.isEmpty()) {
        ScreenText(stringResource(Res.string.calendar_screens_nothing_planned), modifier = Modifier.testTag("calendar-nothing-planned"))
    }
    val shown = if (cut && day.events.size > AGENDA_DAY_ROWS + 1) day.events.take(AGENDA_DAY_ROWS) else day.events
    shown.forEach { event -> DayEventRow(event, day.date, input.members, actions.onOpenItem) }
    val hidden = day.events.size - shown.size
    if (hidden > 0) {
        ScreenRow(
            title = pluralStringResource(Res.plurals.calendar_screens_more_on, hidden, hidden, name),
            lead = {
                Icon(Res.drawable.ic_chevron_right, contentDescription = null, tint = NhaTheme.colors.mutedForeground)
            },
            onClick = { actions.onOpenDay(day.date) },
        )
    }
}

/** An event as a row of [day], whether it lasts all day or not. */
@Composable
internal fun DayEventRow(
    event: ViewEvent,
    day: LocalDate,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    if (event.allDay) AllDayEventRow(event, members, onOpen) else TimedEventRow(event, day, members, onOpen)
}

/** What is said where the rows would be: nothing there, or it didn't load. */
@Composable
internal fun CalendarMessage(
    icon: DrawableResource,
    title: String,
    text: String,
    padding: PaddingValues,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        EmptyMessage(icon = icon, title = title, text = text)
    }
}
