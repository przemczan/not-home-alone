package com.nothomealone.admin.family

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.admin.data.FamilySettings
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.admin.modules.moduleLabel
import com.nothomealone.admin.modules.moduleName
import com.nothomealone.admin.modules.requiredOff
import com.nothomealone.calendar.view.zoneName
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_screens_load_failed_text
import com.nothomealone.resources.common_settings_family_mobile_name_and_time
import com.nothomealone.resources.common_settings_family_mobile_no_name
import com.nothomealone.resources.common_settings_family_mobile_not_loaded
import com.nothomealone.resources.common_settings_family_name_label
import com.nothomealone.resources.common_settings_family_time_zone_label
import com.nothomealone.resources.common_settings_modules_empty
import com.nothomealone.resources.common_settings_modules_mobile_hint
import com.nothomealone.resources.common_settings_modules_mobile_switch_on_first
import com.nothomealone.resources.common_settings_modules_needs
import com.nothomealone.resources.common_settings_modules_off
import com.nothomealone.resources.common_settings_modules_on
import com.nothomealone.resources.common_settings_modules_title
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_house
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingSwitchRow
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Between modules named in one phrase, as "Tasks, Notes". */
internal const val MODULE_SEPARATOR = ", "

@Composable
internal fun moduleNames(modules: List<ModuleSwitch>): String = modules.map { moduleName(it.key) }.joinToString(MODULE_SEPARATOR)

@Composable
internal fun FamilyList(
    uiState: FamilySettingsUiState,
    padding: PaddingValues,
    onOpen: (FamilyPanel) -> Unit,
    onSwitch: (ModuleSwitch, Boolean) -> Unit,
) {
    when (val family = uiState.family) {
        LoadState.Loading -> {
            LoadingRows()
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_house,
                title = stringResource(Res.string.common_settings_family_mobile_not_loaded),
                text = stringResource(Res.string.calendar_screens_load_failed_text),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            val (settings, modules) = family.data
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                SectionTitle(stringResource(Res.string.common_settings_family_mobile_name_and_time))
                SettingRow(
                    text = stringResource(Res.string.common_settings_family_name_label),
                    icon = Res.drawable.ic_house,
                    value = familyNameText(settings),
                    onClick = { onOpen(FamilyPanel.Name) },
                )
                SettingRow(
                    text = stringResource(Res.string.common_settings_family_time_zone_label),
                    icon = Res.drawable.ic_globe,
                    value = zoneName(settings.timeZone),
                    onClick = { onOpen(FamilyPanel.TimeZone) },
                )
                SectionTitle(stringResource(Res.string.common_settings_modules_title))
                modules.forEach { ModuleRow(it, modules, on = uiState.shownOn(it), onSwitch = onSwitch) }
                ScreenHint(
                    stringResource(
                        if (modules.isEmpty()) Res.string.common_settings_modules_empty else Res.string.common_settings_modules_mobile_hint,
                    ),
                )
            }
        }
    }
}

@Composable
private fun familyNameText(settings: FamilySettings): String =
    settings.name.orEmpty().ifEmpty { stringResource(Res.string.common_settings_family_mobile_no_name) }

/** Says which modules it needs, or which to switch on before it can go on. */
@Composable
private fun ModuleRow(
    module: ModuleSwitch,
    modules: List<ModuleSwitch>,
    on: Boolean,
    onSwitch: (ModuleSwitch, Boolean) -> Unit,
) {
    val needed = requiredOff(module, modules)
    val requires = modules.filter { it.key in module.requires }
    SettingSwitchRow(
        text = moduleName(module.key),
        icon = moduleLabel(module.key).icon,
        checked = on,
        onCheckedChange = { onSwitch(module, it) },
        supporting =
            when {
                needed.isNotEmpty() -> {
                    pluralStringResource(Res.plurals.common_settings_modules_mobile_switch_on_first, needed.size, moduleNames(needed))
                }

                requires.isNotEmpty() -> {
                    pluralStringResource(Res.plurals.common_settings_modules_needs, requires.size, moduleNames(requires))
                }

                else -> {
                    null
                }
            },
        blocked = needed.isNotEmpty(),
    )
}

/** What the dock finds: the name, the time zone and each module, which a tap switches as its row does. */
@Composable
internal fun foundFamilySettings(
    uiState: FamilySettingsUiState,
    onOpen: (FamilyPanel) -> Unit,
    onSwitch: (ModuleSwitch, Boolean) -> Unit,
): List<FoundSetting> {
    val (settings, modules) = uiState.loaded ?: return emptyList()
    val section = stringResource(Res.string.common_settings_modules_title)
    return listOf(
        FoundSetting(
            text = stringResource(Res.string.common_settings_family_name_label),
            icon = Res.drawable.ic_house,
            value = familyNameText(settings),
            onOpen = { onOpen(FamilyPanel.Name) },
        ),
        FoundSetting(
            text = stringResource(Res.string.common_settings_family_time_zone_label),
            icon = Res.drawable.ic_globe,
            value = zoneName(settings.timeZone),
            onOpen = { onOpen(FamilyPanel.TimeZone) },
        ),
    ) +
        modules.map { module ->
            val on = uiState.shownOn(module)
            FoundSetting(
                text = moduleName(module.key),
                icon = moduleLabel(module.key).icon,
                value = stringResource(if (on) Res.string.common_settings_modules_on else Res.string.common_settings_modules_off),
                where = section,
                onOpen = { onSwitch(module, !on) },
            )
        }
}
