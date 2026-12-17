package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.text.resolve
import com.nothomealone.text.weekdayDateText
import kotlinx.datetime.LocalDate

/**
 * A date in a form (design 9.3): the [label] above the [date] as the app's language writes it, "Thu 17 Dec
 * 2026", which opens the system's date picker on tap, days before [minDate] left out. The picked date goes to
 * [onDateChange]; backing out of the picker changes nothing.
 */
@Composable
fun DateField(
    label: String,
    date: LocalDate,
    onDateChange: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
    minDate: LocalDate? = null,
) {
    val picker = rememberDateTimePicker()
    val currentOnDateChange by rememberUpdatedState(onDateChange)
    PickerField(
        label = label,
        value = weekdayDateText(date).resolve(),
        icon = Res.drawable.ic_calendar,
        onClick = { picker.pickDate(date, minDate) { currentOnDateChange(it) } },
        modifier = modifier,
        enabled = enabled,
        error = error,
    )
}
