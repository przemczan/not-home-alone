package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import kotlinx.datetime.LocalTime

/**
 * A time of day in a form (design 9.3): the [label] above the [time] on the app's 24-hour clock, "17:00",
 * which opens the system's time picker on tap. The picked time goes to [onTimeChange]; backing out of the
 * picker changes nothing.
 */
@Composable
fun TimeField(
    label: String,
    time: LocalTime,
    onTimeChange: (LocalTime) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
) {
    TimeField(
        label = label,
        time = time,
        placeholder = "",
        pickFrom = time,
        onTimeChange = onTimeChange,
        modifier = modifier,
        enabled = enabled,
        error = error,
    )
}

/**
 * A time a form may leave empty, as a task's due time (design 9.3): without a [time] it shows [placeholder],
 * and its picker opens on [pickFrom]. Clearing the time is the form's own action, as the system's picker has none.
 */
@Composable
fun TimeField(
    label: String,
    time: LocalTime?,
    placeholder: String,
    pickFrom: LocalTime,
    onTimeChange: (LocalTime) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    error: String? = null,
) {
    val picker = rememberDateTimePicker()
    val currentOnTimeChange by rememberUpdatedState(onTimeChange)
    PickerField(
        label = label,
        value = time?.let(::clockText) ?: placeholder,
        icon = Res.drawable.ic_clock,
        onClick = { picker.pickTime(time ?: pickFrom) { currentOnTimeChange(it) } },
        modifier = modifier,
        enabled = enabled,
        error = error,
    )
}

/** [time] as `08:30`, as the app writes a time everywhere. */
internal fun clockText(time: LocalTime): String = "${time.hour.toString().padStart(2, '0')}:${time.minute.toString().padStart(2, '0')}"
