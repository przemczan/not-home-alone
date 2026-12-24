package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import kotlinx.datetime.LocalDate

/**
 * Picks several days in one calendar, in the dock's panel over the form that opened it, beside [dateTimePanel]: a
 * tap picks a day and another drops it. With [max] picked the others can't be, and [fullNote] says so. The wide
 * button, named by [setLabel] for how many are picked, answers through [onSet] and waits for the first;
 * [onClose] returns with nothing set. It opens at the first of [days], or at [today].
 */
@Composable
fun daysPanel(
    key: Any,
    title: String,
    days: Set<LocalDate>,
    today: LocalDate,
    max: Int,
    fullNote: String,
    setLabel: @Composable (count: Int) -> String,
    onSet: (Set<LocalDate>) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var picked by remember(key) { mutableStateOf(days) }
    var month by remember(key) { mutableStateOf((days.minOrNull() ?: today).let { LocalDate(it.year, it.month, 1) }) }
    var pickingYear by remember(key) { mutableStateOf(false) }
    val full = picked.size >= max
    return DockPanel(
        key = key,
        title = title,
        onClose = { if (pickingYear) pickingYear = false else onClose() },
        row = {
            DockButtonRow(
                text = setLabel(picked.size),
                onClick = { onSet(picked) },
                enabled = picked.isNotEmpty(),
                modifier = Modifier.testTag("days-set"),
            )
        },
    ) {
        PanelTitle(title)
        MonthRow(month, minDate = null, pickingYear, onPickYear = { pickingYear = it }, onMonthChange = { month = it })
        MonthOrYears(
            month = month,
            minDate = null,
            today = today,
            picked = picked,
            pickingYear = pickingYear,
            onPick = { day -> picked = if (day in picked) picked - day else picked + day },
            onPickYear = { year ->
                month = LocalDate(year, month.month, 1)
                pickingYear = false
            },
            pickable = { day -> !full || day in picked },
        )
        if (full) PanelHint(fullNote)
    }
}
