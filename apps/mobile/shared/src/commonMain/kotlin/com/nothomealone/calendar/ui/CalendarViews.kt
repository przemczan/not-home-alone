package com.nothomealone.calendar.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.calendar.ui.components.EventRow
import com.nothomealone.calendar.ui.components.MonthGrid
import com.nothomealone.calendar.ui.components.TimeGrid
import com.nothomealone.calendar.ui.components.dayHeading
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.dayAfter
import com.nothomealone.calendar.view.dotsByDay
import com.nothomealone.calendar.view.eventsOn
import com.nothomealone.calendar.view.listDaysOf
import com.nothomealone.calendar.view.timedBlocksOn
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_no_events
import com.nothomealone.resources.calendar_toolbar_today
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import org.jetbrains.compose.resources.stringResource

/** Room under the views' last item, so the New event button never covers it. */
internal val FAB_ROOM: Dp = 88.dp

private const val MINUTES_IN_HOUR = 60

/** What a view draws: the state's items, members by id, and now on the shown zone's clock. */
internal class ViewInput(
    val uiState: CalendarUiState,
    val events: List<ViewEvent>,
    val members: Map<String, Member>,
    val now: LocalDateTime,
)

/** The view [CalendarUiState.view] picks, each opening as its design says. */
@Composable
internal fun CalendarViewBody(
    input: ViewInput,
    actions: CalendarActions,
    onEmptySlot: ((LocalDateTime) -> Unit)?,
) {
    val state = input.uiState
    when (state.view) {
        CalendarView.Month -> {
            MonthView(input, actions)
        }

        CalendarView.List -> {
            key(state.range) { ListView(input, actions) }
        }

        CalendarView.Week, CalendarView.Day -> {
            val days = generateSequence(state.range.from, ::dayAfter).takeWhile { it <= state.range.to }.toList()
            // The Week opens at the hour before now; the Day at its first item, or now.
            val firstHour =
                if (state.view == CalendarView.Week) {
                    input.now.hour - 1
                } else {
                    timedBlocksOn(input.events, state.date).firstOrNull()?.let { it.startMinute / MINUTES_IN_HOUR } ?: input.now.hour
                }
            key(state.view, state.range) {
                TimeGrid(
                    days = days,
                    events = input.events,
                    members = input.members,
                    today = state.today,
                    now = input.now,
                    firstHour = firstHour,
                    onEvent = actions.onOpenItem,
                    onOpenDay = actions.onOpenDay,
                    onEmptySlot = onEmptySlot,
                )
            }
        }
    }
}

/** Design 10.1: the month's grid, then the picked day's items, birthdays first. */
@Composable
private fun MonthView(
    input: ViewInput,
    actions: CalendarActions,
) {
    val state = input.uiState
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = FAB_ROOM)) {
        MonthGrid(
            range = state.range,
            month = state.date.month,
            today = state.today,
            picked = state.date,
            dots = dotsByDay(input.events),
            onDayPick = actions.onDatePick,
            modifier = Modifier.padding(horizontal = NhaSpacing.space1),
        )
        DayHeader(date = state.date, today = false)
        DayEvents(events = eventsOn(input.events, state.date, birthdaysFirst = true), day = state.date, input = input, actions = actions)
    }
}

/** Design 10.4: the month as an agenda, only the days with something on, opening at today. */
@Composable
private fun ListView(
    input: ViewInput,
    actions: CalendarActions,
) {
    val state = input.uiState
    val days = listDaysOf(input.events, state.range)
    if (days.isEmpty()) {
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) { NothingPlanned() }
        return
    }
    val opening = days.indexOfFirst { it.date >= state.today }.coerceAtLeast(0)
    LazyColumn(
        state = rememberLazyListState(initialFirstVisibleItemIndex = opening),
        modifier = Modifier.fillMaxSize().testTag("calendar-list"),
        contentPadding = PaddingValues(bottom = FAB_ROOM),
    ) {
        items(days, key = { it.date.toString() }) { day ->
            Column {
                DayHeader(date = day.date, today = day.date == state.today)
                DayEvents(events = day.events, day = day.date, input = input, actions = actions)
            }
        }
    }
}

/** A day's heading (the design's `.sh`), with "Today" on today. */
@Composable
private fun DayHeader(
    date: LocalDate,
    today: Boolean,
) {
    SectionHeader(title = dayHeading(date), note = if (today) stringResource(Res.string.calendar_toolbar_today) else null)
}

/** A section's heading in a calendar list (the design's `.sh`), with a [note] in the accent at its end. */
@Composable
internal fun SectionHeader(
    title: String,
    note: String? = null,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space5, bottom = NhaSpacing.space2)
                .semantics(mergeDescendants = true) { heading() },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Text(
            text = title.uppercase(),
            style = NhaTheme.typography.overline,
            color = NhaTheme.colors.subtleForeground,
            modifier = Modifier.weight(1f),
        )
        if (note != null) {
            Text(text = note, style = NhaTheme.typography.label, color = NhaTheme.colors.brandSubtleForeground)
        }
    }
}

@Composable
private fun DayEvents(
    events: List<ViewEvent>,
    day: LocalDate,
    input: ViewInput,
    actions: CalendarActions,
) {
    if (events.isEmpty()) {
        NothingPlanned()
        return
    }
    Column(modifier = Modifier.padding(horizontal = NhaSpacing.space4), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        events.forEach { event -> EventRow(event = event, day = day, members = input.members, onClick = actions.onOpenItem) }
    }
}

@Composable
private fun NothingPlanned() {
    Text(
        text = stringResource(Res.string.calendar_no_events),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = NhaSpacing.space4,
                    vertical = NhaSpacing.space2,
                ).testTag("calendar-nothing-planned"),
    )
}
