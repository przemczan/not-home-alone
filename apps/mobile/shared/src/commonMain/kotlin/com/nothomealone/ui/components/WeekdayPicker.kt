package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.today.weekdayName
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.DayOfWeek
import org.jetbrains.compose.resources.stringResource

/**
 * The days of the week to pick from, Monday first, sharing one line: the [picked] ones in ink. A tap calls
 * [onToggle], and the caller decides whether that one may go. At large text they show their first letter only, as
 * screen readers say each whole.
 */
@Composable
fun WeekdayPicker(
    picked: Set<DayOfWeek>,
    onToggle: (DayOfWeek) -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    Row(
        // So little at the sides, and the gaps inside the touch areas, that each day is 48 dp wide on a 360 dp phone.
        modifier = modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space1),
    ) {
        DayOfWeek.entries.forEach { weekday ->
            val selected = weekday in picked
            val name = stringResource(weekdayName(weekday))
            val short = stringResource(shortWeekday(weekday))
            val interactionSource = remember { MutableInteractionSource() }
            Box(
                modifier =
                    Modifier
                        .weight(1f)
                        .toggleable(selected, interactionSource, indication = null, role = Role.Checkbox) { onToggle(weekday) }
                        .padding(horizontal = NhaSpacing.space0Point5, vertical = NhaSpacing.space1)
                        .heightIn(min = NhaSpacing.space10)
                        .nhaFocusRing(interactionSource, CircleShape)
                        .background(if (selected) colors.primary else DesignLook.fill, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = if (largeText) short.take(1) else short,
                    style = NhaTheme.typography.bodySm,
                    fontWeight = NhaFontWeight.weightMedium,
                    color = if (selected) colors.primaryForeground else colors.foreground,
                    maxLines = 1,
                    overflow = TextOverflow.Clip,
                    softWrap = false,
                    modifier = Modifier.semantics { contentDescription = name },
                )
            }
        }
    }
}
