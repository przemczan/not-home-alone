package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.view.wallClockIn
import com.nothomealone.data.cache.LoadState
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
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberFindText
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The status line of a screen the calendar pushes: offline, [getting] it, couldn't load, or what [ready] says of what loaded. */
@Composable
internal fun <T> loadedStatus(
    state: LoadState<T>,
    offline: Boolean,
    timeZone: TimeZone,
    getting: StringResource,
    ready: @Composable (T) -> ScreenStatus,
): ScreenStatus {
    val content = state as? LoadState.Content
    val asOf = content?.let { clockText(wallClockIn(it.loadedAt, timeZone).time) }
    return when {
        offline -> offlineStatus(asOf = asOf)
        state == LoadState.Loading -> ScreenStatus(stringResource(getting))
        content == null -> couldNotLoadStatus()
        content.staleError != null -> couldNotLoadStatus(asOf = asOf)
        else -> ready(content.data)
    }
}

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
