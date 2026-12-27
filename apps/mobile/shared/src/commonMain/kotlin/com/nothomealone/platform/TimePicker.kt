package com.nothomealone.platform

import androidx.compose.runtime.Composable
import kotlinx.datetime.LocalTime

/**
 * The system's time picker, which a time field opens: it starts on the time the field shows, and the time the member
 * picks goes to `onPicked`; backing out calls nothing. A day is picked in the app's own month (ui/components/DateGrid.kt).
 */
interface TimePicker {
    /** Opens the time picker on [initial], in 24 hours or 12 as the phone's own setting says. */
    fun pickTime(
        initial: LocalTime,
        onPicked: (LocalTime) -> Unit,
    )
}

@Composable
expect fun rememberTimePicker(): TimePicker
