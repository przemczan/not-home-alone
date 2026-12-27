package com.nothomealone.platform

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import kotlinx.datetime.LocalTime

/** The tests' stand-in for the system picker: whatever is in [nextTime] is what the member "picks". */
object JvmTimePicker {
    @Volatile
    var nextTime: LocalTime? = null
}

@Composable
actual fun rememberTimePicker(): TimePicker =
    remember {
        object : TimePicker {
            override fun pickTime(
                initial: LocalTime,
                onPicked: (LocalTime) -> Unit,
            ) {
                JvmTimePicker.nextTime?.let(onPicked)
            }
        }
    }
