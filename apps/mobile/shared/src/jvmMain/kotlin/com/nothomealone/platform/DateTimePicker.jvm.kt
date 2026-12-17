package com.nothomealone.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime

/** The tests' stand-in for the system pickers: whatever is in [nextDate] or [nextTime] is what the member "picks". */
object JvmDateTimePickers {
    @Volatile
    var nextDate: LocalDate? = null

    @Volatile
    var nextTime: LocalTime? = null
}

@Composable
actual fun rememberDateTimePicker(): DateTimePicker =
    remember {
        object : DateTimePicker {
            override fun pickDate(
                initial: LocalDate,
                minDate: LocalDate?,
                onPicked: (LocalDate) -> Unit,
            ) {
                JvmDateTimePickers.nextDate?.let(onPicked)
            }

            override fun pickTime(
                initial: LocalTime,
                onPicked: (LocalTime) -> Unit,
            ) {
                JvmDateTimePickers.nextTime?.let(onPicked)
            }
        }
    }
