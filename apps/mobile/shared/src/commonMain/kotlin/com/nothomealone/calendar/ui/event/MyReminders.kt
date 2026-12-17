package com.nothomealone.calendar.ui.event

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.calendar.data.MyEventReminders
import com.nothomealone.calendar.data.OWN_REMINDERS_MAX
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.components.ReminderChips
import com.nothomealone.calendar.ui.components.myRemindersSummary
import com.nothomealone.calendar.view.startingReminderChoices
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_mine_change
import com.nothomealone.resources.calendar_reminders_mine_editor_hint
import com.nothomealone.resources.calendar_reminders_mine_editor_title
import com.nothomealone.resources.calendar_reminders_mine_every_repeat
import com.nothomealone.resources.calendar_reminders_mine_load_failed
import com.nothomealone.resources.calendar_reminders_mine_save
import com.nothomealone.resources.calendar_reminders_mine_title
import com.nothomealone.resources.calendar_reminders_mine_turn_off
import com.nothomealone.resources.calendar_reminders_mine_use_default
import com.nothomealone.resources.ic_bell
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * "My reminders" on the event sheet (design 10.6), as the web's my-reminders.tsx: what the occurrence gives the
 * member, "Default: 1 hour before", and Change, which opens [MyRemindersSheet]. Nothing shows while they load.
 * They are only the member's, and on a [repeats] event apply to every repeat.
 */
@Composable
internal fun MyRemindersRow(
    reminders: LoadState<MyEventReminders>,
    repeats: Boolean,
    busy: Boolean,
    onSave: (List<ReminderChoice>) -> Unit,
    onUseDefault: () -> Unit,
) {
    val loaded =
        when (reminders) {
            LoadState.Loading -> {
                return
            }

            is LoadState.Error -> {
                ListRow(
                    title = stringResource(Res.string.calendar_reminders_mine_title),
                    supportingText = stringResource(Res.string.calendar_reminders_mine_load_failed),
                    leading = { Icon(icon = Res.drawable.ic_bell, contentDescription = null) },
                )
                return
            }

            is LoadState.Content -> {
                reminders.data
            }
        }
    val sheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    // The choices being edited while the sheet is open, from the reminders the member gets now; null while shut.
    var editing by remember { mutableStateOf<List<ReminderChoice>?>(null) }
    ListRow(
        title = stringResource(Res.string.calendar_reminders_mine_title),
        supportingText = myRemindersSummary(loaded),
        leading = { Icon(icon = Res.drawable.ic_bell, contentDescription = null) },
        trailing = {
            Button(
                text = stringResource(Res.string.calendar_reminders_mine_change),
                onClick = {
                    editing = startingReminderChoices(loaded)
                    scope.launch { sheet.expand() }
                },
                variant = ButtonVariant.Ghost,
                enabled = !busy,
                modifier = Modifier.testTag("my-reminders-change"),
            )
        },
    )
    MyRemindersSheet(
        state = sheet,
        reminders = loaded,
        chosen = editing.orEmpty(),
        repeats = repeats,
        onChosenChange = { editing = it },
        onDismiss = { editing = null },
        onSave = { choices ->
            onSave(choices)
            scope.launch { sheet.hide() }
        },
        onUseDefault = {
            onUseDefault()
            scope.launch { sheet.hide() }
        },
    )
}

/**
 * The sheet of the member's own reminders on the event: up to [OWN_REMINDERS_MAX] of the times the occurrence's
 * kind offers, as chips, then "Turn off" while they get any of their own or the default, and "Use my default"
 * while they set their own; Save at the foot, while any is chosen.
 */
@Composable
private fun MyRemindersSheet(
    state: BottomSheetState,
    reminders: MyEventReminders,
    chosen: List<ReminderChoice>,
    repeats: Boolean,
    onChosenChange: (List<ReminderChoice>) -> Unit,
    onDismiss: () -> Unit,
    onSave: (List<ReminderChoice>) -> Unit,
    onUseDefault: () -> Unit,
) {
    BottomSheet(
        state = state,
        onDismiss = onDismiss,
        title = stringResource(Res.string.calendar_reminders_mine_editor_title),
        footer = {
            Button(
                text = stringResource(Res.string.calendar_reminders_mine_save),
                onClick = { onSave(chosen) },
                enabled = chosen.isNotEmpty(),
                modifier = Modifier.fillMaxWidth().testTag("my-reminders-save"),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text = pluralStringResource(Res.plurals.calendar_reminders_mine_editor_hint, OWN_REMINDERS_MAX, OWN_REMINDERS_MAX),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            ReminderChips(kind = reminders.kind, chosen = chosen, onChosenChange = onChosenChange)
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                if (reminders.own?.isEmpty() != true) {
                    Button(
                        text = stringResource(Res.string.calendar_reminders_mine_turn_off),
                        onClick = { onSave(emptyList()) },
                        variant = ButtonVariant.Secondary,
                    )
                }
                if (reminders.own != null) {
                    Button(
                        text = stringResource(Res.string.calendar_reminders_mine_use_default),
                        onClick = onUseDefault,
                        variant = ButtonVariant.Ghost,
                    )
                }
            }
            if (repeats) {
                Text(
                    text = stringResource(Res.string.calendar_reminders_mine_every_repeat),
                    style = NhaTheme.typography.caption,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
        }
    }
}
