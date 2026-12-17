package com.nothomealone.platform

import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.text.format.DateFormat
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn

/**
 * The framework's DatePickerDialog and TimePickerDialog, in the activity's theme: no Material dependency.
 * Their months count from 0, LocalDate's from 1.
 */
@Composable
actual fun rememberDateTimePicker(): DateTimePicker {
    val context = LocalContext.current
    return remember(context) {
        object : DateTimePicker {
            override fun pickDate(
                initial: LocalDate,
                minDate: LocalDate?,
                onPicked: (LocalDate) -> Unit,
            ) {
                val dialog =
                    DatePickerDialog(
                        context,
                        { _, year, month, day -> onPicked(LocalDate(year, month + 1, day)) },
                        initial.year,
                        initial.month.ordinal,
                        initial.day,
                    )
                if (minDate != null) {
                    // The picker reads its bounds as instants in the phone's time zone.
                    dialog.datePicker.minDate = minDate.atStartOfDayIn(TimeZone.currentSystemDefault()).toEpochMilliseconds()
                }
                dialog.show()
            }

            override fun pickTime(
                initial: LocalTime,
                onPicked: (LocalTime) -> Unit,
            ) {
                TimePickerDialog(
                    context,
                    { _, hour, minute -> onPicked(LocalTime(hour, minute)) },
                    initial.hour,
                    initial.minute,
                    DateFormat.is24HourFormat(context),
                ).show()
            }
        }
    }
}
