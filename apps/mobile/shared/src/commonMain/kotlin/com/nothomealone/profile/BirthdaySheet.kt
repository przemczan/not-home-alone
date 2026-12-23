package com.nothomealone.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.max
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_birthday_day
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_birthday_month
import com.nothomealone.resources.accounts_profile_birthday_year
import com.nothomealone.resources.accounts_profile_mobile_birthday_no_year
import com.nothomealone.resources.accounts_profile_mobile_birthday_remove
import com.nothomealone.resources.accounts_profile_mobile_birthday_save
import com.nothomealone.text.shortMonthName
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.WheelColumn
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.wheelBand
import com.nothomealone.ui.components.wheelValueStyle
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.stringResource

/**
 * The birthday on three wheels, as the quiet hours' time wheel: the day, the month and the year, which may
 * be "No year". The days follow the month, and February has its 29th only in a leap year or without one.
 * "Save" saves it and closes; "Remove birthday", while there is one, removes it.
 */
@Composable
internal fun BirthdaySheet(
    state: BottomSheetState,
    birthday: Birthday?,
    currentYear: Int,
    onBirthdayChosen: (Birthday?) -> Unit,
) {
    val scope = rememberCoroutineScope()

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { state.hide() }
    }
    // The footer and the wheels share the choice, so it lives out here; each opening starts from the saved birthday.
    var day by remember(birthday) { mutableIntStateOf(birthday?.day ?: 1) }
    var month by remember(birthday) { mutableIntStateOf(birthday?.month ?: 1) }
    var year by remember(birthday) { mutableIntStateOf(birthday?.year ?: NO_YEAR) }
    BottomSheet(
        state = state,
        onDismiss = {
            day = birthday?.day ?: 1
            month = birthday?.month ?: 1
            year = birthday?.year ?: NO_YEAR
        },
        title = stringResource(Res.string.accounts_profile_birthday_label),
        footer = {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                if (birthday != null) {
                    Button(
                        text = stringResource(Res.string.accounts_profile_mobile_birthday_remove),
                        onClick = { closeThen { onBirthdayChosen(null) } },
                        variant = ButtonVariant.Secondary,
                        modifier = Modifier.weight(1f),
                    )
                }
                Button(
                    text = stringResource(Res.string.accounts_profile_mobile_birthday_save),
                    onClick = {
                        val chosen = Birthday(day = day, month = month, year = year.takeIf { it != NO_YEAR })
                        closeThen { if (chosen != birthday) onBirthdayChosen(chosen) }
                    },
                    modifier = Modifier.weight(1f),
                )
            }
        },
    ) {
        BirthdayWheels(
            day = day,
            month = month,
            year = year,
            currentYear = currentYear,
            onChange = { newDay, newMonth, newYear ->
                month = newMonth
                year = newYear
                day = newDay.coerceAtMost(daysInMonth(newMonth, newYear.takeIf { it != NO_YEAR }))
            },
        )
    }
}

/** The day, the month and the year on three wheels; the days follow the month and the year. At large text the year goes under the others. */
@Composable
internal fun BirthdayWheels(
    day: Int,
    month: Int,
    year: Int,
    currentYear: Int,
    onChange: (day: Int, month: Int, year: Int) -> Unit,
    enabled: Boolean = true,
) {
    val days = (1..daysInMonth(month, year.takeIf { it != NO_YEAR })).toList()
    val years = remember(currentYear) { listOf(NO_YEAR) + (currentYear downTo currentYear - YEARS_BACK) }
    val monthNames = Month.entries.map { stringResource(if (largeText) shortMonthName(it) else monthName(it)) }
    val noYear = stringResource(Res.string.accounts_profile_mobile_birthday_no_year)
    val yearLabel: (Int) -> String = { if (it == NO_YEAR) noYear else it.toString() }

    val density = LocalDensity.current
    val valueStyle = wheelValueStyle()
    val measurer = rememberTextMeasurer()

    fun widthOf(labels: List<String>): Dp =
        with(density) {
            val widest = labels.maxOf { measurer.measure(it, valueStyle).size.width }
            max(NhaSpacing.space14, widest.toDp() + NhaSpacing.space2 * 2)
        }
    val rowHeight =
        with(density) {
            max(
                MinimumTouchTarget,
                measurer
                    .measure("00", valueStyle)
                    .size.height
                    .toDp(),
            )
        }

    val dayAndMonth: @Composable () -> Unit = {
        WheelColumn(
            values = days,
            selectedIndex = day - 1,
            onSelect = { onChange(days[it], month, year) },
            description = stringResource(Res.string.accounts_profile_birthday_day),
            rowHeight = rowHeight,
            width = widthOf(listOf("00")),
            valueStyle = valueStyle,
            label = { it.toString() },
            enabled = enabled,
        )
        WheelColumn(
            values = MONTHS,
            selectedIndex = month - 1,
            onSelect = { onChange(day, MONTHS[it], year) },
            description = stringResource(Res.string.accounts_profile_birthday_month),
            rowHeight = rowHeight,
            width = widthOf(monthNames),
            valueStyle = valueStyle,
            label = { monthNames[it - 1] },
            enabled = enabled,
        )
    }
    val yearWheel: @Composable () -> Unit = {
        WheelColumn(
            values = years,
            selectedIndex = years.indexOf(year).coerceAtLeast(0),
            onSelect = { onChange(day, month, years[it]) },
            description = stringResource(Res.string.accounts_profile_birthday_year),
            rowHeight = rowHeight,
            width = widthOf(listOf(noYear, "0000")),
            valueStyle = valueStyle,
            label = yearLabel,
            enabled = enabled,
        )
    }
    if (largeText) {
        Column {
            WheelRow(rowHeight) { dayAndMonth() }
            WheelRow(rowHeight) { yearWheel() }
        }
    } else {
        WheelRow(rowHeight) {
            dayAndMonth()
            yearWheel()
        }
    }
}

/** Wheels side by side on one band. */
@Composable
private fun WheelRow(
    rowHeight: Dp,
    wheels: @Composable () -> Unit,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2)
                .wheelBand(rowHeight),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) { wheels() }
}

/** How many days [month] (1 to 12) has; February has 29 in a leap [year], and without a year. */
internal fun daysInMonth(
    month: Int,
    year: Int?,
): Int =
    when (month) {
        2 -> if (year == null || isLeapYear(year)) 29 else 28
        4, 6, 9, 11 -> 30
        else -> 31
    }

private fun isLeapYear(year: Int): Boolean = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)

private val MONTHS: List<Int> = (1..12).toList()

/** The year wheel's first value, "No year". */
internal const val NO_YEAR = 0

/** How far back the year wheel goes from this year. */
private const val YEARS_BACK = 120
