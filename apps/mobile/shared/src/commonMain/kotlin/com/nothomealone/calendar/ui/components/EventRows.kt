package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate

/** What lasts all day, as a row of Today and of the agenda: a birthday under a cake, in its member's colour. */
@Composable
internal fun AllDayEventRow(
    event: ViewEvent,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    ScreenRow(
        title = viewEventTitle(event),
        supporting = peopleAndPlace(event, members).ifEmpty { null },
        lead = { LeadTile(if (event.birthday) Res.drawable.ic_cake else Res.drawable.ic_calendar) },
        bar = eventColour(event.colour).color,
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("calendar-event-${event.key}"),
    )
}

/** An event with times as a row of [day], on Today and in the agenda: when it starts and ends, who and where. */
@Composable
internal fun TimedEventRow(
    event: ViewEvent,
    day: LocalDate,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    ScreenRow(
        title = viewEventTitle(event),
        supporting = peopleAndPlace(event, members).ifEmpty { null },
        lead = { LeadTime(start = viewEventStart(event, day), end = clockText(event.end.time).takeIf { event.end > event.start }) },
        bar = eventColour(event.colour).color,
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("calendar-event-${event.key}"),
    )
}
