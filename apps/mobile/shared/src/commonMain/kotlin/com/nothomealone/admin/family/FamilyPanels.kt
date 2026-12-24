package com.nothomealone.admin.family

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import com.nothomealone.admin.data.FAMILY_NAME_MAX_LENGTH
import com.nothomealone.admin.modules.moduleName
import com.nothomealone.profile.ProfileClock
import com.nothomealone.profile.familyTimeZonePanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_name_save
import com.nothomealone.resources.common_settings_family_mobile_name_hint
import com.nothomealone.resources.common_settings_family_name_label
import com.nothomealone.resources.common_settings_modules_cascade_title
import com.nothomealone.resources.common_settings_modules_mobile_switch_off_all
import com.nothomealone.resources.common_settings_modules_mobile_switch_off_text
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the screen itself has open in its dock; the question before switching off is the ViewModel's. */
internal enum class FamilyPanel { Name, TimeZone }

@Composable
internal fun familyPanel(
    uiState: FamilySettingsUiState,
    open: FamilyPanel?,
    actions: FamilySettingsActions,
    clock: ProfileClock,
    onClose: () -> Unit,
): DockPanel? {
    uiState.confirmingOff?.let { return switchOffQuestion(it, actions) }
    val settings = uiState.loaded?.settings ?: return null
    return when (open) {
        null -> {
            null
        }

        FamilyPanel.Name -> {
            namePanel(settings.name.orEmpty(), uiState.saving, actions.onSaveName, onClose)
        }

        FamilyPanel.TimeZone -> {
            familyTimeZonePanel(
                key = FamilyPanel.TimeZone,
                timeZone = settings.timeZone,
                clock = clock,
                onTimeZoneChosen = actions.onTimeZoneChosen,
                onClose = onClose,
            )
        }
    }
}

/** It stays open until the name is saved, so one the server refused isn't typed again. */
@Composable
private fun namePanel(
    saved: String,
    saving: Boolean,
    onSave: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_settings_family_name_label)
    val input = rememberTextFieldState(saved)
    val changed = input.text.toString().trim() != saved
    val save = {
        when {
            !changed -> onClose()
            !saving -> onSave(input.text.toString())
        }
    }
    return DockPanel(
        key = FamilyPanel.Name,
        title = title,
        onClose = onClose,
        hasUnsavedChanges = changed && !saving,
        row = { DockButtonRow(text = stringResource(Res.string.accounts_profile_mobile_name_save), onClick = save, busy = saving) },
    ) {
        PanelNameField(state = input, placeholder = title, maxLength = FAMILY_NAME_MAX_LENGTH, focusOnOpen = true, onDone = save)
        PanelHint(stringResource(Res.string.common_settings_family_mobile_name_hint))
    }
}

/** Orange, not red: nothing is deleted. */
@Composable
private fun switchOffQuestion(
    switchingOff: SwitchingOff,
    actions: FamilySettingsActions,
): DockPanel {
    val (module, withIt) = switchingOff
    val name = moduleName(module.key)
    return questionPanel(
        key = switchingOff,
        title = stringResource(Res.string.common_settings_modules_cascade_title, name),
        text = pluralStringResource(Res.plurals.common_settings_modules_mobile_switch_off_text, withIt.size, moduleNames(withIt), name),
        act = pluralStringResource(Res.plurals.common_settings_modules_mobile_switch_off_all, withIt.size),
        onAct = actions.onSwitchOffConfirmed,
        onClose = actions.onSwitchOffDismissed,
        destructive = false,
    )
}
