package com.nothomealone.platform

import androidx.compose.runtime.Composable
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime

@Composable
actual fun rememberDateTimePicker(): DateTimePicker = NoDateTimePicker

/** A stand-in that opens nothing, until "iOS look and habits" (docs/mobile-app/decisions/0033). */
private object NoDateTimePicker : DateTimePicker {
    override fun pickDate(
        initial: LocalDate,
        minDate: LocalDate?,
        onPicked: (LocalDate) -> Unit,
    ) = Unit

    override fun pickTime(
        initial: LocalTime,
        onPicked: (LocalTime) -> Unit,
    ) = Unit
}
