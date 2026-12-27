package com.nothomealone.platform

import android.app.TimePickerDialog
import android.text.format.DateFormat
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import kotlinx.datetime.LocalTime

/** The framework's TimePickerDialog, in the activity's theme: no Material dependency. */
@Composable
actual fun rememberTimePicker(): TimePicker {
    val context = LocalContext.current
    return remember(context) {
        object : TimePicker {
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
