package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.dayAfter
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.tappable
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.stringResource

private val DAY_HEIGHT = 52.dp
private val DAY_CIRCLE = 32.dp
private val DOT_SIZE = 6.dp

/** The week's days from Monday, as the grids head their columns. */
val WEEK_DAYS: List<DayOfWeek> = DayOfWeek.entries

/** The short weekday names, Monday first, over the month's columns. */
@Composable
fun WeekdayHeader(modifier: Modifier = Modifier) {
    Row(modifier = modifier.fillMaxWidth()) {
        WEEK_DAYS.forEach { day ->
            Text(
                text = stringResource(shortWeekday(day)),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.subtleForeground,
                textAlign = TextAlign.Center,
                modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space2),
            )
        }
    }
}

/**
 * Design 10.1's grid: the weeks of [range] from Monday, each day with a dot per member colour of its items
 * ([dots], at most four); days outside [month] are muted, [today] is filled in the accent and [picked] is
 * ringed. Tapping a day picks it.
 */
@Composable
fun MonthGrid(
    range: ViewRange,
    month: Month,
    today: LocalDate,
    picked: LocalDate,
    dots: Map<LocalDate, List<String>>,
    onDayPick: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
) {
    val days = generateSequence(range.from, ::dayAfter).takeWhile { it <= range.to }.toList()
    Column(modifier = modifier.fillMaxWidth()) {
        WeekdayHeader()
        days.chunked(WEEK_DAYS.size).forEach { week ->
            Row(modifier = Modifier.fillMaxWidth()) {
                week.forEach { day ->
                    MonthDay(
                        day = day,
                        inMonth = day.month == month,
                        today = day == today,
                        picked = day == picked,
                        dots = dots[day].orEmpty(),
                        onClick = { onDayPick(day) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

@Composable
private fun MonthDay(
    day: LocalDate,
    inMonth: Boolean,
    today: Boolean,
    picked: Boolean,
    dots: List<String>,
    onClick: () -> Unit,
    modifier: Modifier,
) {
    val colors = NhaTheme.colors
    val circle =
        when {
            today && picked -> {
                Modifier
                    .border(2.dp, colors.brand, CircleShape)
                    .padding(3.dp)
                    .background(colors.brand, CircleShape)
            }

            today -> {
                Modifier.background(colors.brand, CircleShape)
            }

            picked -> {
                Modifier.border(2.dp, colors.foreground, CircleShape)
            }

            else -> {
                Modifier
            }
        }
    val textColour =
        when {
            today -> colors.brandForeground
            inMonth -> colors.foreground
            else -> colors.subtleForeground
        }
    Column(
        modifier =
            modifier
                .height(DAY_HEIGHT)
                .tappable(onClick)
                .semantics { selected = picked }
                .testTag("calendar-day-$day")
                .padding(top = NhaSpacing.space1),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Box(modifier = Modifier.size(DAY_CIRCLE).then(circle), contentAlignment = Alignment.Center) {
            Text(
                text = day.day.toString(),
                style = NhaTheme.typography.body.copy(fontWeight = if (today) FontWeight.SemiBold else FontWeight.Medium),
                color = textColour,
            )
        }
        Row(modifier = Modifier.height(DOT_SIZE), horizontalArrangement = Arrangement.spacedBy(3.dp)) {
            dots.forEach { colour ->
                Box(modifier = Modifier.size(DOT_SIZE).background(memberColor(colour).color, CircleShape))
            }
        }
    }
}
