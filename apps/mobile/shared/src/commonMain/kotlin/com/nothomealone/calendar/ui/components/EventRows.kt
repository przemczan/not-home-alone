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
import com.nothomealone.ui.components.OutsideMark
import com.nothomealone.ui.components.OutsideNameIcon
import com.nothomealone.ui.components.RowBar
import com.nothomealone.ui.components.ScreenRow
import kotlinx.datetime.LocalDate

/** The bar before an item's text: filled in its member's colour, or hollow in its outside calendar's. */
@Composable
internal fun eventBar(event: ViewEvent): RowBar =
    event.outside?.let { RowBar(eventColour(it.colour).color, hollow = true) } ?: RowBar(eventColour(event.colour).color)

/** The outside icon before the calendar's name in an outside event's second line; null for the family's own. */
@Composable
private fun outsideLead(event: ViewEvent): (@Composable () -> Unit)? = event.outside?.let { { OutsideNameIcon(eventColour(it.colour)) } }

/**
 * What lasts all day, as a row of Today and of the agenda: a birthday under a cake, in its member's colour, and an
 * outside event under its calendar's mark.
 */
@Composable
internal fun AllDayEventRow(
    event: ViewEvent,
    members: Map<String, Member>,
    onOpen: (ViewEvent) -> Unit,
) {
    val outside = event.outside
    ScreenRow(
        title = viewEventTitle(event),
        supporting = viewEventDetails(event, members).ifEmpty { null },
        supportingLead = outsideLead(event),
        lead = {
            if (outside != null) {
                OutsideMark(eventColour(outside.colour))
            } else {
                LeadTile(if (event.birthday) Res.drawable.ic_cake else Res.drawable.ic_calendar)
            }
        },
        // The mark already carries the calendar's colour.
        bar = if (outside == null) eventBar(event) else null,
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
        supporting = viewEventDetails(event, members).ifEmpty { null },
        supportingLead = outsideLead(event),
        lead = { LeadTime(start = viewEventStart(event, day), end = viewEventEnd(event, day)) },
        bar = eventBar(event),
        onClick = { onOpen(event) },
        modifier = Modifier.testTag("calendar-event-${event.key}"),
    )
}
