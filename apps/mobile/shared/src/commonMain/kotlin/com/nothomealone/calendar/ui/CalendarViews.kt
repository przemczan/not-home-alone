package com.nothomealone.calendar.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.setValue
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
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.dayAfter
import com.nothomealone.calendar.view.dotsByDay
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.calendar.view.timedBlocksOn
import com.nothomealone.calendar.view.visibleRange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_screens_events
import com.nothomealone.resources.calendar_screens_load_failed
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
import com.nothomealone.states.loadErrorReason
import com.nothomealone.text.dayHeading
import com.nothomealone.text.shortDay
import com.nothomealone.ui.components.DateGrid
import com.nothomealone.ui.components.DateGridDay
import com.nothomealone.ui.components.DateGridDot
import com.nothomealone.ui.components.DateGridHandle
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.first
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

private const val MINUTES_IN_HOUR = 60

/** What a view draws: the state's items, members by id, and now on the shown zone's clock. */
internal class ViewInput(
    val uiState: CalendarUiState,
    val events: List<ViewEvent>,
    val members: Map<String, Member>,
    val now: LocalDateTime,
)

private fun ViewRange.days(): List<LocalDate> = generateSequence(from, ::dayAfter).takeWhile { it <= to }.toList()

/**
 * The dates over the calendar: the picked day's week, or its whole month, with a dot per member who has something on
 * and a hollow one per outside calendar.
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
                dots =
                    if (week) {
                        emptyList()
                    } else {
                        dots[day].orEmpty().map {
                            DateGridDot(
                                eventColour(it.colour).color,
                                hollow = it.outside,
                            )
                        }
                    },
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

/** What is under the dates: the picked day's rows, on the agenda and the month, or the hours of a day or a week. */
@Composable
internal fun CalendarViewBody(
    input: ViewInput,
    actions: CalendarActions,
    onMore: (LocalDate, List<ViewEvent>) -> Unit,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
    padding: PaddingValues,
) {
    val state = input.uiState
    val listsDay = state.view == CalendarView.Agenda || state.view == CalendarView.Month
    when {
        // The days shown before say nothing of these, so their rows wait; the hours stay, empty.
        state.events == LoadState.Loading || (listsDay && state.daysLoading) -> {
            ScreenLoading(padding)
        }

        state.events is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_calendar_days,
                title = stringResource(Res.string.calendar_screens_load_failed),
                text = stringResource(loadErrorReason(state.events.cause)),
                padding = padding,
            )
        }

        listsDay -> {
            // Another day starts at its top.
            key(state.date) {
                Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                    DayRows(input, actions.onOpenItem)
                }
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
            // The Day's first item is known once its days are loaded.
            key(state.view, state.range, !week && state.daysLoading) {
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

/** The picked day's heading over its rows, or that nothing is planned. */
@Composable
private fun DayRows(
    input: ViewInput,
    onOpen: (ViewEvent) -> Unit,
) {
    val day = input.uiState.date
    val events = eventsOn(input.events, day, birthdaysFirst = true)
    val name = shortDay(day)
    SectionTitle(title = if (day == input.uiState.today) stringResource(Res.string.calendar_screens_today, name) else name)
    if (events.isEmpty()) {
        ScreenText(stringResource(Res.string.calendar_screens_nothing_planned), modifier = Modifier.testTag("calendar-nothing-planned"))
    }
    events.forEach { event -> DayEventRow(event, day, input.members, onOpen) }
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
