package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

/** How many days the strip shows at once: a week, or fewer at large text, where a weekday needs more room. */
private const val DAYS_SHOWN = 7
private const val DAYS_SHOWN_AT_LARGE_TEXT = 5

/** How far a day's circle grows with the text, so the strip stays two lines high over a map. */
private const val MOST_CIRCLE_SCALE = 1.6f

/** One day of a [DayStrip]: its [weekday] over its [number], and the whole date as screen readers say it. */
data class StripDay(
    val weekday: String,
    val number: String,
    val label: String,
    val today: Boolean = false,
)

/**
 * The days to pick from in one line, such as a history's: [days] newest first, the newest at the strip's end, and the
 * older ones scroll in from its start. Today is orange, as in a month, and another day picked has a ring.
 */
@Composable
fun DayStrip(
    days: List<StripDay>,
    selected: Int,
    onSelect: (index: Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    val shown = if (largeText) DAYS_SHOWN_AT_LARGE_TEXT else DAYS_SHOWN
    LazyRow(
        state = rememberLazyListState(initialFirstVisibleItemIndex = (selected - shown + 1).coerceAtLeast(0)),
        reverseLayout = true,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3),
        modifier = modifier.fillMaxWidth().selectableGroup(),
    ) {
        itemsIndexed(days) { index, day ->
            DayCell(day, picked = index == selected, onClick = { onSelect(index) }, modifier = Modifier.fillParentMaxWidth(1f / shown))
        }
    }
}

@Composable
private fun DayCell(
    day: StripDay,
    picked: Boolean,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val circle =
        when {
            day.today -> Modifier.background(colors.brand, CircleShape)
            picked -> Modifier.border(NhaSpacing.space0Point5, colors.foreground, CircleShape)
            else -> Modifier
        }
    val scale = LocalDensity.current.fontScale.coerceIn(1f, MOST_CIRCLE_SCALE)
    Column(
        modifier =
            modifier
                .nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.md))
                .selectable(picked, interactionSource, indication = null, role = Role.RadioButton, onClick = onClick)
                .semantics { contentDescription = day.label },
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = day.weekday,
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
            softWrap = false,
            modifier = Modifier.clearAndSetSemantics {},
        )
        Column(modifier = Modifier.heightIn(min = NhaSpacing.space12), verticalArrangement = Arrangement.Center) {
            Box(
                modifier = Modifier.size((NhaSpacing.space8 + NhaSpacing.space0Point5) * scale).then(circle),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = day.number,
                    style = NhaTheme.typography.body,
                    fontWeight = if (day.today || picked) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
                    color = if (day.today) colors.brandForeground else colors.foreground,
                    softWrap = false,
                    modifier = Modifier.clearAndSetSemantics {},
                )
            }
        }
    }
}
