package com.nothomealone.settings

import androidx.compose.runtime.Composable
import com.nothomealone.language.appLanguages
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_settings_mobile_follow_profile
import com.nothomealone.resources.accounts_settings_mobile_language_hint
import com.nothomealone.resources.accounts_settings_mobile_theme_auto
import com.nothomealone.resources.accounts_settings_mobile_theme_auto_supporting
import com.nothomealone.resources.accounts_settings_mobile_theme_hint
import com.nothomealone.resources.common_theme_dark
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.common_theme_light
import com.nothomealone.resources.ic_languages
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_sun_moon
import com.nothomealone.resources.ic_user
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.theme.ThemeMode
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What Settings opens from its dock. */
internal enum class SettingsPanel { Theme, Language, AppLock }

/** Automatic, Light or Dark for this phone; a pick applies at once and closes the panel. */
@Composable
internal fun themePanel(
    themeMode: ThemeMode,
    onThemeChosen: (ThemeMode) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_theme_label)
    return DockPanel(key = SettingsPanel.Theme, title = title, onClose = onClose) {
        PanelTitle(title)
        ThemeMode.entries.forEach { mode ->
            PickRow(
                text = stringResource(themeName(mode)),
                picked = mode == themeMode,
                onPick = {
                    if (mode != themeMode) onThemeChosen(mode)
                    onClose()
                },
                supporting =
                    stringResource(Res.string.accounts_settings_mobile_theme_auto_supporting).takeIf { mode == ThemeMode.Auto },
                lead = { LeadTile(themeIcon(mode)) },
            )
        }
        PanelHint(stringResource(Res.string.accounts_settings_mobile_theme_hint))
    }
}

/** The profile's language, then each the app is translated into, for this phone; a pick applies at once and closes the panel. */
@Composable
internal fun languagePanel(
    phoneLanguage: String?,
    profileLanguage: String?,
    onLanguageChosen: (String?) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_profile_language_label)
    val pick = { language: String? ->
        if (language != phoneLanguage) onLanguageChosen(language)
        onClose()
    }
    return DockPanel(key = SettingsPanel.Language, title = title, onClose = onClose) {
        PanelTitle(title)
        PickRow(
            text = stringResource(Res.string.accounts_settings_mobile_follow_profile),
            picked = phoneLanguage == null,
            onPick = { pick(null) },
            supporting = profileLanguage?.let { languageName(it) },
            lead = { LeadTile(Res.drawable.ic_user) },
        )
        appLanguages.forEach { language ->
            PickRow(
                text = languageName(language),
                picked = language == phoneLanguage,
                onPick = { pick(language) },
                lead = { LeadTile(Res.drawable.ic_languages) },
            )
        }
        PanelHint(stringResource(Res.string.accounts_settings_mobile_language_hint))
    }
}

internal fun themeName(mode: ThemeMode): StringResource =
    when (mode) {
        ThemeMode.Auto -> Res.string.accounts_settings_mobile_theme_auto
        ThemeMode.Light -> Res.string.common_theme_light
        ThemeMode.Dark -> Res.string.common_theme_dark
    }

private fun themeIcon(mode: ThemeMode): DrawableResource =
    when (mode) {
        ThemeMode.Auto -> Res.drawable.ic_sun_moon
        ThemeMode.Light -> Res.drawable.ic_sun
        ThemeMode.Dark -> Res.drawable.ic_moon
    }
