package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.view.reminderChoicesFor
import com.nothomealone.calendar.view.sameChoiceAs
import com.nothomealone.calendar.view.withReminder
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.TimeField
import com.nothomealone.ui.theme.NhaSpacing

/**
 * The member's own reminders as chips (design 10.6's sheet and 10.7): every time an occurrence of [kind] offers,
 * [chosen] ones selected, at most [OWN_REMINDERS_MAX], the rest disabled once that many are chosen. An all-day
 * kind's chosen reminders each show their time below the chips, which opens the time picker, as the web gives each
 * reminder its own time.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ReminderChips(
    kind: ReminderKind,
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
            reminderChoicesFor(kind).forEach { choice ->
                val selected = chosen.any { it.sameChoiceAs(choice) }
                Chip(
                    text = reminderChoiceLabel(choice),
                    selected = selected,
                    onSelectedChange = { onChosenChange(chosen.withReminder(choice, it)) },
                    enabled = selected || chosen.size < OWN_REMINDERS_MAX,
                )
            }
        }
        ReminderDayTimes(chosen = chosen, onChosenChange = onChosenChange)
    }
}

/** Each chosen all-day reminder's own time, as a field that opens the time picker. */
@Composable
internal fun ReminderDayTimes(
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
) {
    chosen.filterIsInstance<ReminderChoice.Day>().forEach { day ->
        TimeField(
            label = reminderChoiceLabel(day),
            time = day.time,
            onTimeChange = { time -> onChosenChange(chosen.map { if (it == day) day.copy(time = time) else it }) },
        )
    }
}
