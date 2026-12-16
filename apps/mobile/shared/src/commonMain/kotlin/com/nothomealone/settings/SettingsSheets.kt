package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import com.nothomealone.language.appLanguages
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_settings_mobile_follow_profile
import com.nothomealone.resources.accounts_settings_mobile_language_hint
import com.nothomealone.resources.accounts_settings_mobile_theme_auto_supporting
import com.nothomealone.resources.accounts_settings_mobile_theme_hint
import com.nothomealone.resources.common_theme_auto
import com.nothomealone.resources.common_theme_dark
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.common_theme_light
import com.nothomealone.resources.ic_moon
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_sun
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Design 5.4: Auto, Light or Dark for this phone. A tap applies it at once and closes the sheet; a swipe
 * down or Back closes it unchanged.
 */
@Composable
internal fun ThemeSheet(
    state: BottomSheetState,
    themeMode: ThemeMode,
    onThemeChosen: (ThemeMode) -> Unit,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.common_theme_label)) {
        ChoiceList(
            choices =
                listOf(
                    Choice(
                        ThemeMode.Auto,
                        stringResource(themeName(ThemeMode.Auto)),
                        supportingText = stringResource(Res.string.accounts_settings_mobile_theme_auto_supporting),
                        icon = Res.drawable.ic_smartphone,
                    ),
                    Choice(ThemeMode.Light, stringResource(themeName(ThemeMode.Light)), icon = Res.drawable.ic_sun),
                    Choice(ThemeMode.Dark, stringResource(themeName(ThemeMode.Dark)), icon = Res.drawable.ic_moon),
                ),
            selected = themeMode,
            onChoose = { chosen ->
                if (chosen != themeMode) onThemeChosen(chosen)
                scope.launch { state.hide() }
            },
        )
        SheetHint(stringResource(Res.string.accounts_settings_mobile_theme_hint))
    }
}

/**
 * Design 5.5: "Follow my profile", named after the profile's language, then each language the app is
 * translated into, in its own name. A tap applies it at once and closes the sheet.
 */
@Composable
internal fun AppLanguageSheet(
    state: BottomSheetState,
    phoneLanguage: String?,
    profileLanguage: String?,
    onLanguageChosen: (String?) -> Unit,
) {
    val scope = rememberCoroutineScope()
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.accounts_profile_language_label)) {
        ChoiceList(
            choices =
                listOf(
                    Choice<String?>(
                        null,
                        stringResource(Res.string.accounts_settings_mobile_follow_profile),
                        supportingText = profileLanguage?.let { languageName(it) },
                    ),
                ) + appLanguages.map { Choice(it, languageName(it)) },
            selected = phoneLanguage,
            onChoose = { chosen ->
                if (chosen != phoneLanguage) onLanguageChosen(chosen)
                scope.launch { state.hide() }
            },
        )
        SheetHint(stringResource(Res.string.accounts_settings_mobile_language_hint))
    }
}

/** The theme's name, as the web's theme menu says it. */
internal fun themeName(mode: ThemeMode): StringResource =
    when (mode) {
        ThemeMode.Auto -> Res.string.common_theme_auto
        ThemeMode.Light -> Res.string.common_theme_light
        ThemeMode.Dark -> Res.string.common_theme_dark
    }
