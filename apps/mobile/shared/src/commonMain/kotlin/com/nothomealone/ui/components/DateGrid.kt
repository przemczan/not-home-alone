package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_today
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource
import kotlin.math.abs

/** How many dots a day shows; with more, the last gives way to a grey dash. */
private const val MAX_DOTS = 3

/** A dot under a day: round in a member's colour, or a [hollow] square in an outside calendar's. */
class DateGridDot(
    val color: Color,
    val hollow: Boolean = false,
)

/** One day of a [DateGrid]. */
class DateGridDay(
    val date: LocalDate,
    /** What screen readers call it, such as "Saturday 26 December, 2 events"; the grid says "Today" before it. */
    val label: String,
    /** Whose what is on that day is. */
    val dots: List<DateGridDot> = emptyList(),
    /** A day of the month before or after, in grey. */
    val outside: Boolean = false,
    /** One that can't be picked, such as a day before the start, is pale. */
    val enabled: Boolean = true,
)

/**
 * Whole weeks of [days] from Monday under the weekdays' names, as a calendar's dates and in the panel that picks
 * one: [today] filled in orange, the [picked] day ringed, and under each day a dot per
 * member who has something on, then one per outside calendar.
 */
@Composable
fun DateGrid(
    days: List<DateGridDay>,
    today: LocalDate,
    picked: LocalDate?,
    onPick: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) = DateGrid(days = days, today = today, picked = setOfNotNull(picked), onPick = onPick, modifier = modifier)

/** A [DateGrid] where several days can be [picked], each ringed; a tap on one calls [onPick] to add it or drop it. */
@Composable
fun DateGrid(
    days: List<DateGridDay>,
    today: LocalDate,
    picked: Set<LocalDate>,
    onPick: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space3)) {
        Row(modifier = Modifier.fillMaxWidth()) {
            DayOfWeek.entries.forEach { weekday ->
                val name = stringResource(shortWeekday(weekday))
                Text(
                    text = if (largeText) name.take(1) else name,
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.subtleForeground,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.weight(1f).padding(bottom = NhaSpacing.space1),
                )
            }
        }
        days.chunked(DayOfWeek.entries.size).forEach { week ->
            Row(modifier = Modifier.fillMaxWidth()) {
                week.forEach { day ->
                    DateCell(day, today = day.date == today, picked = day.date in picked, onPick = onPick, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun DateCell(
    day: DateGridDay,
    today: Boolean,
    picked: Boolean,
    onPick: (LocalDate) -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val label = if (today) "${stringResource(Res.string.common_moments_today)}, ${day.label}" else day.label
    val interactionSource = remember { MutableInteractionSource() }
    val ring = if (picked) Modifier.border(NhaSpacing.space0Point5, colors.foreground, CircleShape) else Modifier
    // A gap between today's fill and the ring, so both show on a picked today. Drawn, not laid out: the number keeps its room.
    val gap = if (picked) NhaSpacing.space1 else NhaSpacing.space0
    val fill = if (today) Modifier.drawBehind { drawCircle(colors.brand, radius = size.minDimension / 2 - gap.toPx()) } else Modifier
    Column(
        modifier =
            modifier
                .heightIn(min = NhaSpacing.controlLg)
                .nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.lg))
                .selectable(picked, interactionSource, indication = null, enabled = day.enabled, role = Role.Button) { onPick(day.date) }
                .then(if (day.enabled) Modifier else Modifier.alpha(DisabledAlpha))
                .testTag("date-${day.date}"),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
    ) {
        Box(
            // At large text as wide as a seventh of the narrowest phone leaves, so two digits stay whole.
            modifier =
                Modifier
                    .size(if (largeText) NhaSpacing.controlMd else NhaSpacing.space8 + NhaSpacing.space0Point5)
                    .then(ring)
                    .then(fill),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = day.date.day.toString(),
                style = NhaTheme.typography.body.copy(fontFeatureSettings = "tnum"),
                fontWeight = if (today || picked) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                color =
                    when {
                        today -> colors.brandForeground
                        day.outside -> colors.subtleForeground
                        else -> colors.foreground
                    },
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Visible,
                modifier = Modifier.semantics { contentDescription = label },
            )
        }
        Dots(day.dots)
    }
}

@Composable
private fun Dots(dots: List<DateGridDot>) {
    val size = NhaSpacing.space1 + NhaSpacing.spacePx
    val more = dots.size > MAX_DOTS
    Row(
        modifier = Modifier.height(size),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
    ) {
        dots.take(if (more) MAX_DOTS - 1 else MAX_DOTS).forEach { dot ->
            val look =
                if (dot.hollow) {
                    Modifier.border(OutsideOutlineWidth, dot.color, RoundedCornerShape(OutsideOutlineWidth))
                } else {
                    Modifier.background(dot.color, CircleShape)
                }
            // A hollow one a little larger, so its middle stays open, without making the row higher.
            Box(modifier = Modifier.requiredSize(if (dot.hollow) NhaSpacing.space1Point5 else size).then(look))
        }
        if (more) {
            Box(modifier = Modifier.width(size * 2).height(size).background(NhaTheme.colors.subtleForeground, CircleShape))
        }
    }
}

/**
 * The handle under a [DateGrid] that opens the month from the week and folds it again: a pull down calls [onPull]
 * with true and a pull up with false; a tap or a screen reader does the one its [label] names, [opens] or folds.
 */
@Composable
fun DateGridHandle(
    label: String,
    opens: Boolean,
    onPull: (open: Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val threshold = with(LocalDensity.current) { NhaSpacing.space6.toPx() }
    val currentOnPull by rememberUpdatedState(onPull)
    var pulled by remember { mutableFloatStateOf(0f) }
    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .height(NhaSpacing.controlLg)
                .draggable(
                    state = rememberDraggableState { pulled += it },
                    orientation = Orientation.Vertical,
                    onDragStarted = { pulled = 0f },
                    onDragStopped = { if (abs(pulled) >= threshold) currentOnPull(pulled > 0) },
                ).nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.lg))
                .clickable(interactionSource, indication = null, role = Role.Button) { currentOnPull(opens) }
                .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier =
                Modifier
                    .size(width = NhaSpacing.space10, height = NhaSpacing.space1)
                    .background(NhaTheme.colors.input, CircleShape),
        )
    }
}
