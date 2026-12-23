package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_screen_find
import com.nothomealone.resources.calendar_reminders_screen_no_match
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberFindText
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** A setting as "Find a setting" finds it, with what it is set to; [onOpen] does what a tap on its row does. */
internal class FoundSetting(
    val text: String,
    val icon: DrawableResource,
    val value: String? = null,
    val onOpen: () -> Unit,
)

/** The dock of a screen of settings that save as they change: its field finds one of [settings]. A [row] of its own takes the field's place. */
@Composable
internal fun SettingsDock(
    state: DockState,
    snackbar: SnackbarHostState,
    settings: List<FoundSetting>,
    panel: DockPanel?,
    row: (@Composable () -> Unit)? = null,
) {
    val find = rememberFindText()
    Dock(
        state = state,
        snackbar = snackbar,
        panel = panel ?: if (row == null && find.open) foundPanel(find, settings) else null,
    ) {
        if (row != null) {
            row()
        } else {
            DockFieldRow(state = find.input, placeholder = stringResource(Res.string.calendar_reminders_screen_find))
        }
    }
}

@Composable
private fun foundPanel(
    find: FindText,
    settings: List<FoundSetting>,
): DockPanel {
    val found = settings.filter { it.text.contains(find.text, ignoreCase = true) }
    return DockPanel(
        key = "settings-found",
        title = stringResource(Res.string.calendar_reminders_screen_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        found.forEach { setting ->
            OptionRow(
                text = setting.text,
                icon = setting.icon,
                value = setting.value,
                onClick = {
                    find.clear()
                    setting.onOpen()
                },
            )
        }
        if (found.isEmpty()) PanelText(stringResource(Res.string.calendar_reminders_screen_no_match))
    }
}
