package com.nothomealone.platform

import androidx.compose.runtime.Composable
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime

/**
 * The system's date and time pickers, which a date or time field opens (design 9.3): each starts on
 * the value the field shows, and a value the member picks goes to `onPicked`; backing out calls nothing.
 */
interface DateTimePicker {
    /** Opens the date picker on [initial]; days before [minDate] can't be picked. */
    fun pickDate(
        initial: LocalDate,
        minDate: LocalDate?,
        onPicked: (LocalDate) -> Unit,
    )

    /** Opens the time picker on [initial], in 24 hours or 12 as the phone's own setting says. */
    fun pickTime(
        initial: LocalTime,
        onPicked: (LocalTime) -> Unit,
    )
}

@Composable
expect fun rememberDateTimePicker(): DateTimePicker
