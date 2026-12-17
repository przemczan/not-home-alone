package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate

/** An item's colours: its member's, or the neutral tone when it has none. */
@Composable
fun eventColour(colour: String?): NhaMemberColor =
    if (colour == null) {
        NhaMemberColor(color = NhaTheme.colors.borderStrong, subtle = NhaTheme.colors.muted, foreground = NhaTheme.colors.foreground)
    } else {
        memberColor(colour)
    }

/** A tap target that shows no ripple, as Unstyled's theme gives none: the item itself says what it opens. */
fun Modifier.tappable(onClick: () -> Unit): Modifier =
    clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick)

/** The tinted fill with the member's bar down its left edge, as the design's `.ev` and `.blk`. */
fun Modifier.eventTint(
    colour: NhaMemberColor,
    bar: Dp,
    radius: Dp,
): Modifier =
    clip(RoundedCornerShape(radius))
        .background(colour.subtle)
        .drawBehind { drawRect(colour.color, size = Size(bar.toPx(), size.height)) }

/**
 * One item in a day's list (the design's `.ev`), in its member's colour: its start time, or the cake for a
 * birthday and the calendar for any other all-day item, then its title over "All day · Turns 12" or its
 * people and place. Tapping it opens it.
 */
@Composable
fun EventRow(
    event: ViewEvent,
    day: LocalDate,
    members: Map<String, Member>,
    onClick: (ViewEvent) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colour = eventColour(event.colour)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .eventTint(colour, bar = 4.dp, radius = NhaRadius.lg)
                .tappable { onClick(event) }
                .padding(
                    start = NhaSpacing.space2Point5 + 4.dp,
                    end = NhaSpacing.space3,
                    top = NhaSpacing.space2,
                    bottom = NhaSpacing.space2,
                ).testTag("calendar-event-${event.key}"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(modifier = Modifier.widthIn(min = 44.dp)) {
            when {
                event.allDay -> {
                    val icon = if (event.birthday) Res.drawable.ic_cake else Res.drawable.ic_calendar
                    Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = colour.foreground)
                }

                // An item that began the day before is on from midnight.
                else -> {
                    val start = if (event.start.date < day) "00:00" else clockText(event.start.time)
                    Text(text = start, style = NhaTheme.typography.mono, color = colour.foreground)
                }
            }
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = viewEventTitle(event),
                style = NhaTheme.typography.body.copy(fontWeight = FontWeight.SemiBold),
                color = colour.foreground,
            )
            val details = viewEventDetails(event, members)
            if (details.isNotEmpty()) {
                Text(text = details, style = NhaTheme.typography.bodySm, color = colour.foreground)
            }
        }
    }
}
