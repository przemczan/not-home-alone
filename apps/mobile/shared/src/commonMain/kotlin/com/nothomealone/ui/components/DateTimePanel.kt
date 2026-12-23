package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_left
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.mobile_components_date_another_time
import com.nothomealone.resources.mobile_components_date_earlier_month
import com.nothomealone.resources.mobile_components_date_later_month
import com.nothomealone.resources.mobile_components_date_no_time
import com.nothomealone.resources.mobile_components_date_set_day
import com.nothomealone.resources.mobile_components_date_set_day_at
import com.nothomealone.resources.mobile_components_date_time
import com.nothomealone.text.dayHeading
import com.nothomealone.text.monthTitle
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.minus
import kotlinx.datetime.plus
import org.jetbrains.compose.resources.stringResource

/** The times most things start at, which a tap picks; "Another time" picks any. */
private val UsualTimes = listOf(8, 9, 10, 12, 15, 17, 19).map { LocalTime(it, 0) }

/** The months a [dateTimePanel] can show, as far as its month can be turned. */
private val PickableYears = 1900..2199

/**
 * Picks a [date] and, unless [time] is null, a time of day, in the dock's panel over the form that opened it: a month
 * to turn, whose days before [minDate] can't be picked, then the times the caller offers for the picked day
 * ([timesOn]), the one set now among them, and "Another time" in the phone's own picker. Its wide button names what it
 * sets, "Set Tue 22 Dec at 11:00", and answers through [onSet]; [onClose] returns with nothing set.
 * With [timeFrom] the time may be left out: "No time" stands first, which a null [time] picks, and "Another time" then
 * starts there.
 */
@Composable
fun dateTimePanel(
    key: Any,
    title: String,
    date: LocalDate,
    time: LocalTime?,
    today: LocalDate,
    onSet: (LocalDate, LocalTime?) -> Unit,
    onClose: () -> Unit,
    minDate: LocalDate? = null,
    timesOn: (LocalDate) -> List<LocalTime> = { UsualTimes },
    timeFrom: LocalTime? = null,
): DockPanel {
    var pickedDate by remember(key, date) { mutableStateOf(date) }
    var pickedTime by remember(key, time) { mutableStateOf(time) }
    var month by remember(key, date) { mutableStateOf(LocalDate(date.year, date.month, 1)) }
    val picker = rememberDateTimePicker()
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = {
            val day = shortDayAndMonth(pickedDate, today)
            DockButtonRow(
                text =
                    pickedTime?.let { stringResource(Res.string.mobile_components_date_set_day_at, day, clockText(it)) }
                        ?: stringResource(Res.string.mobile_components_date_set_day, day),
                onClick = { onSet(pickedDate, pickedTime) },
                modifier = Modifier.testTag("date-set"),
            )
        },
    ) {
        PanelTitle(
            title = title,
            supporting = monthTitle(month.year, month.month),
            trailing = { MonthSteps(month, minDate, onMonthChange = { month = it }) },
        )
        DateGrid(days = monthDays(month, minDate), today = today, picked = pickedDate, onPick = { pickedDate = it })
        val chosen = pickedTime
        (chosen ?: timeFrom)?.let { startsAt ->
            PanelLabel(stringResource(Res.string.mobile_components_date_time))
            ChipGroup {
                if (timeFrom != null) {
                    ChoiceChip(
                        text = stringResource(Res.string.mobile_components_date_no_time),
                        selected = chosen == null,
                        onSelectedChange = { pickedTime = null },
                        onlyOne = true,
                    )
                }
                (timesOn(pickedDate) + listOfNotNull(time)).distinct().sorted().forEach { offered ->
                    ChoiceChip(
                        text = clockText(offered),
                        selected = offered == chosen,
                        onSelectedChange = { pickedTime = offered },
                        onlyOne = true,
                    )
                }
            }
            OptionRow(
                text = stringResource(Res.string.mobile_components_date_another_time),
                icon = Res.drawable.ic_clock,
                value = chosen?.let { clockText(it) },
                onClick = { picker.pickTime(startsAt) { pickedTime = it } },
            )
        }
    }
}

@Composable
private fun MonthSteps(
    month: LocalDate,
    minDate: LocalDate?,
    onMonthChange: (LocalDate) -> Unit,
) {
    val earlier = month.minus(1, DateTimeUnit.MONTH)
    val later = month.plus(1, DateTimeUnit.MONTH)
    val hasEarlier = earlier.year in PickableYears && (minDate == null || month > minDate)
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        StepButton(
            icon = Res.drawable.ic_chevron_left,
            label = stringResource(Res.string.mobile_components_date_earlier_month),
            onClick = if (hasEarlier) ({ onMonthChange(earlier) }) else null,
        )
        StepButton(
            icon = Res.drawable.ic_chevron_right,
            label = stringResource(Res.string.mobile_components_date_later_month),
            onClick = if (later.year in PickableYears) ({ onMonthChange(later) }) else null,
        )
    }
}

/** The whole weeks [month] falls on, from its first day's Monday. */
@Composable
private fun monthDays(
    month: LocalDate,
    minDate: LocalDate?,
): List<DateGridDay> {
    val first = month.minus(month.dayOfWeek.isoDayNumber - 1, DateTimeUnit.DAY)
    val last = month.plus(1, DateTimeUnit.MONTH).minus(1, DateTimeUnit.DAY)
    return generateSequence(first) { it.plus(1, DateTimeUnit.DAY) }
        .takeWhile { it <= last || it.dayOfWeek != DayOfWeek.MONDAY }
        .toList()
        .map { day ->
            DateGridDay(
                date = day,
                label = dayHeading(day),
                outside = day.month != month.month,
                enabled = minDate == null || day >= minDate,
            )
        }
}
