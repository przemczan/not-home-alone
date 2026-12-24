package com.nothomealone.ui.components

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import com.composeunstyled.Text
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_left
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.mobile_components_date_another_time
import com.nothomealone.resources.mobile_components_date_earlier_month
import com.nothomealone.resources.mobile_components_date_later_month
import com.nothomealone.resources.mobile_components_date_no_time
import com.nothomealone.resources.mobile_components_date_pick_year
import com.nothomealone.resources.mobile_components_date_set_day
import com.nothomealone.resources.mobile_components_date_set_day_at
import com.nothomealone.resources.mobile_components_date_time
import com.nothomealone.text.dayHeading
import com.nothomealone.text.monthTitle
import com.nothomealone.text.shortDayAndMonth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.DateTimeUnit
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

/** Every month shows as many days, so the panel is as high for each of them. */
private const val DAYS_SHOWN = 6 * 7

/** How many years show over the one picked as the list of them opens. */
private const val YEARS_ABOVE = 2

/** The days and times a [dateTimePanel] doesn't set, as they are in the form already, and the [text] that says so. */
class TakenTimes(
    val text: String,
    val isTaken: (LocalDate, LocalTime?) -> Boolean,
)

/**
 * Picks a [date] and, unless [time] is null, a time of day, in the dock's panel over the form that opened it: a month
 * to turn, or to go to in a year picked from its title, whose days before [minDate] can't be picked, then the times the caller offers for the picked day
 * ([timesOn]), the one set now among them, and "Another time" in the phone's own picker. Its wide button names what it
 * sets, "Set Tue 22 Dec at 11:00", and answers through [onSet]; [onClose] returns with nothing set.
 * With [timeFrom] the time may be left out: "No time" stands first, which a null [time] picks, and "Another time" then
 * starts there.
 * A day and time already [taken] aren't set: tapping the button says why instead.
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
    taken: TakenTimes? = null,
): DockPanel {
    var pickedDate by remember(key, date) { mutableStateOf(date) }
    var pickedTime by remember(key, time) { mutableStateOf(time) }
    var month by remember(key, date) { mutableStateOf(LocalDate(date.year, date.month, 1)) }
    var pickingYear by remember(key, date) { mutableStateOf(false) }
    var refused by remember(key, date) { mutableStateOf<Pair<LocalDate, LocalTime?>?>(null) }
    val picker = rememberDateTimePicker()
    return DockPanel(
        key = key,
        title = title,
        onClose = { if (pickingYear) pickingYear = false else onClose() },
        row = {
            val day = shortDayAndMonth(pickedDate, today)
            DockButtonRow(
                text =
                    pickedTime?.let { stringResource(Res.string.mobile_components_date_set_day_at, day, clockText(it)) }
                        ?: stringResource(Res.string.mobile_components_date_set_day, day),
                onClick = {
                    if (taken?.isTaken(pickedDate, pickedTime) == true) {
                        refused = pickedDate to pickedTime
                    } else {
                        onSet(pickedDate, pickedTime)
                    }
                },
                modifier = Modifier.testTag("date-set"),
            )
        },
    ) {
        PanelTitle(title)
        MonthRow(month, minDate, pickingYear, onPickYear = { pickingYear = it }, onMonthChange = { month = it })
        MonthOrYears(
            month = month,
            minDate = minDate,
            today = today,
            picked = setOf(pickedDate),
            pickingYear = pickingYear,
            onPick = { pickedDate = it },
            onPickYear = { year ->
                month = monthIn(year, month, minDate)
                pickingYear = false
            },
        )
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
        if (taken != null && refused == pickedDate to pickedTime) PanelError(taken.text)
    }
}

/** The [month] shown, whose title opens the years and folds them again, and the steps to the ones beside it. */
@Composable
internal fun MonthRow(
    month: LocalDate,
    minDate: LocalDate?,
    pickingYear: Boolean,
    onPickYear: (Boolean) -> Unit,
    onMonthChange: (LocalDate) -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space3).padding(bottom = NhaSpacing.space2),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            modifier =
                Modifier
                    .weight(1f, fill = false)
                    .heightIn(min = NhaSpacing.controlLg)
                    .nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.lg))
                    .clickable(
                        interactionSource = interactionSource,
                        indication = null,
                        onClickLabel = stringResource(Res.string.mobile_components_date_pick_year),
                        role = Role.Button,
                    ) { onPickYear(!pickingYear) }
                    .testTag("date-month"),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = monthTitle(month.year, month.month),
                style = NhaTheme.typography.body,
                fontWeight = NhaFontWeight.weightSemibold,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f, fill = false),
            )
            Icon(
                icon = if (pickingYear) Res.drawable.ic_chevron_up else Res.drawable.ic_chevron_down,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.mutedForeground,
            )
        }
        if (!pickingYear) MonthSteps(month, minDate, onMonthChange)
    }
}

/** The days of [month] with those [pickable], or in their place and as high the years to pick one from. */
@Composable
internal fun MonthOrYears(
    month: LocalDate,
    minDate: LocalDate?,
    today: LocalDate,
    picked: Set<LocalDate>,
    pickingYear: Boolean,
    onPick: (LocalDate) -> Unit,
    onPickYear: (Int) -> Unit,
    pickable: (LocalDate) -> Boolean = { true },
) {
    var gridHeight by remember { mutableIntStateOf(0) }
    if (pickingYear) {
        YearList(
            years = yearsFrom(minDate),
            shown = month.year,
            onPick = onPickYear,
            modifier = Modifier.height(with(LocalDensity.current) { gridHeight.toDp() }),
        )
    } else {
        DateGrid(
            days = monthDays(month, minDate, pickable),
            today = today,
            picked = picked,
            onPick = onPick,
            modifier = Modifier.onSizeChanged { gridHeight = it.height },
        )
    }
}

/** The [years] to go to, opened at the one [shown]. */
@Composable
private fun YearList(
    years: IntRange,
    shown: Int,
    onPick: (Int) -> Unit,
    modifier: Modifier,
) {
    val first = (shown - years.first - YEARS_ABOVE).coerceAtLeast(0)
    LazyColumn(state = rememberLazyListState(first), modifier = modifier.fillMaxWidth().testTag("date-years")) {
        items(years.count(), key = { years.first + it }) { index ->
            val year = years.first + index
            PickRow(text = year.toString(), picked = year == shown, onPick = { onPick(year) })
        }
    }
}

/** The years that have a day to pick, from [minDate]'s on. */
private fun yearsFrom(minDate: LocalDate?): IntRange = maxOf(PickableYears.first, minDate?.year ?: PickableYears.first)..PickableYears.last

/** The month of [year] that [month] is, or [minDate]'s where that one is over before it. */
private fun monthIn(
    year: Int,
    month: LocalDate,
    minDate: LocalDate?,
): LocalDate {
    val same = LocalDate(year, month.month, 1)
    return if (minDate == null) same else maxOf(same, LocalDate(minDate.year, minDate.month, 1))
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

/** Six weeks from the Monday of [month]'s first day, which hold any month. */
@Composable
private fun monthDays(
    month: LocalDate,
    minDate: LocalDate?,
    pickable: (LocalDate) -> Boolean,
): List<DateGridDay> {
    val first = month.minus(month.dayOfWeek.isoDayNumber - 1, DateTimeUnit.DAY)
    return List(DAYS_SHOWN) { index ->
        val day = first.plus(index, DateTimeUnit.DAY)
        DateGridDay(
            date = day,
            label = dayHeading(day),
            outside = day.month != month.month,
            enabled = (minDate == null || day >= minDate) && pickable(day),
        )
    }
}
