package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_components_settings_dock_find
import com.nothomealone.resources.mobile_components_settings_dock_no_match
import com.nothomealone.text.foldForSearch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * A setting as "Find a setting" finds it, with what it is set to; [onOpen] does what a tap on its row does. One that is
 * inside another screen says [where], such as "Notifications", as may one of a main screen with its section.
 */
class FoundSetting(
    val text: String,
    val icon: DrawableResource,
    val value: String? = null,
    val where: String? = null,
    val onOpen: () -> Unit,
) {
    internal fun isFoundBy(typed: String): Boolean {
        val folded = foldForSearch(typed)
        return listOfNotNull(text, where).any { folded in foldForSearch(it) }
    }
}

/**
 * The dock of a screen of settings that save as they change (docs/mobile-app/ui-guidelines.md, section 2): its field
 * finds one of [settings]. The dots show only with [onOptions]. A [row] of its own takes the field's place. A main screen
 * has the shell's dock instead, with a [FindSettingRow] and a [foundSettingsPanel].
 */
@Composable
fun SettingsDock(
    state: DockState,
    snackbar: SnackbarHostState,
    settings: List<FoundSetting>,
    panel: DockPanel?,
    onOptions: (() -> Unit)? = null,
    row: (@Composable () -> Unit)? = null,
) {
    val find = rememberFindText()
    Dock(
        state = state,
        snackbar = snackbar,
        panel = screenPanel { panel ?: if (row == null && find.open) foundSettingsPanel(find, settings) else null },
    ) {
        if (row != null) {
            row()
        } else {
            FindSettingRow(find, onOptions = onOptions)
        }
    }
}

/** The dock's row of a screen of settings: what is typed in it finds a setting, shown in a [foundSettingsPanel]. */
@Composable
fun FindSettingRow(
    find: FindText,
    onOptions: (() -> Unit)? = null,
) {
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder = stringResource(Res.string.mobile_components_settings_dock_find),
        onOptions = onOptions,
    )
}

/** Those of the [settings] whose name, or where they are, holds the text of [find], for the dock to show while [FindText.open]. */
@Composable
fun foundSettingsPanel(
    find: FindText,
    settings: List<FoundSetting>,
): DockPanel =
    foundPanel(
        key = "settings-found",
        title = stringResource(Res.string.mobile_components_settings_dock_find),
        find = find,
        found = settings.filter { it.isFoundBy(find.text) },
        noMatch = stringResource(Res.string.mobile_components_settings_dock_no_match),
        onPick = { it.onOpen() },
    ) { setting, onClick ->
        OptionRow(
            text = setting.text,
            icon = setting.icon,
            supporting = setting.where,
            value = setting.value,
            onClick = onClick,
        )
    }

/** What the text of [find] found: a [row] for each of [found], or [noMatch]. Picking one clears the text, which closes the panel. */
@Composable
fun <T> foundPanel(
    key: String,
    title: String,
    find: FindText,
    found: List<T>,
    noMatch: String,
    onPick: (T) -> Unit,
    row: @Composable (item: T, onClick: () -> Unit) -> Unit,
): DockPanel =
    DockPanel(key = key, title = title, onClose = find::close, keepsTyping = true) {
        val dock = LocalDockState.current
        found.forEach { item ->
            row(item) {
                find.clear()
                dock.closeThen { onPick(item) }
            }
        }
        if (found.isEmpty()) NoMatchText(noMatch)
    }
