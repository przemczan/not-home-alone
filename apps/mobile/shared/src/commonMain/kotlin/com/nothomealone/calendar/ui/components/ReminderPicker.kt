package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import com.composeunstyled.Text
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.ReminderKind
import com.nothomealone.calendar.view.reminderChoicesFor
import com.nothomealone.calendar.view.sameChoiceAs
import com.nothomealone.calendar.view.withReminder
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_form_mobile_reminders_done
import com.nothomealone.resources.calendar_reminders_mine_editor_hint
import com.nothomealone.resources.calendar_reminders_mine_none
import com.nothomealone.resources.ic_bell
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The member's own reminders as one field, for a form short on room: it shows [chosen] in words, "15 minutes
 * before, 1 day before", or "None", and opens a sheet of every time an occurrence of [kind] offers, each a
 * checkbox, at most [OWN_REMINDERS_MAX] chosen, the rest disabled once that many are. An all-day kind's chosen
 * reminders each show their time below the field, which opens the time picker.
 */
@Composable
fun ReminderPicker(
    label: String,
    kind: ReminderKind,
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
    modifier: Modifier = Modifier,
) {
    val sheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
        // The sheet draws apart from the form; the box keeps it from taking a gap of the column's.
        Box {
            PickerField(
                label = label,
                value =
                    if (chosen.isEmpty()) {
                        stringResource(Res.string.calendar_reminders_mine_none)
                    } else {
                        chosen.map { reminderChoiceLabel(it) }.joinToString(", ")
                    },
                icon = Res.drawable.ic_bell,
                onClick = { scope.launch { sheet.show() } },
            )
            ReminderChoicesSheet(
                state = sheet,
                title = label,
                kind = kind,
                chosen = chosen,
                onChosenChange = onChosenChange,
            )
        }
        ReminderDayTimes(chosen = chosen, onChosenChange = onChosenChange)
    }
}

/** The sheet of [ReminderPicker]: a checkbox for each choice of [kind], and Done at the foot. */
@Composable
private fun ReminderChoicesSheet(
    state: BottomSheetState,
    title: String,
    kind: ReminderKind,
    chosen: List<ReminderChoice>,
    onChosenChange: (List<ReminderChoice>) -> Unit,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(
        state = state,
        onDismiss = {},
        title = title,
        footer = {
            Button(
                text = stringResource(Res.string.calendar_form_mobile_reminders_done),
                onClick = { scope.launch { state.hide() } },
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2)) {
            Text(
                text = pluralStringResource(Res.plurals.calendar_reminders_mine_editor_hint, OWN_REMINDERS_MAX, OWN_REMINDERS_MAX),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            reminderChoicesFor(kind).forEach { choice ->
                val selected = chosen.any { it.sameChoiceAs(choice) }
                Checkbox(
                    checked = selected,
                    onCheckedChange = { onChosenChange(chosen.withReminder(choice, it)) },
                    label = reminderChoiceLabel(choice),
                    enabled = selected || chosen.size < OWN_REMINDERS_MAX,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}
