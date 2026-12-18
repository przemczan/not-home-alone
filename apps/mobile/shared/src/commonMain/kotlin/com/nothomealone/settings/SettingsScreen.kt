package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.admin.BackupsRoute
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.FamilySettingsRoute
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.ModulesSettingsRoute
import com.nothomealone.admin.UpdatesRoute
import com.nothomealone.profile.languageName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.accounts_profile_language_label
import com.nothomealone.resources.accounts_settings_mobile_about
import com.nothomealone.resources.accounts_settings_mobile_about_app
import com.nothomealone.resources.accounts_settings_mobile_about_summary
import com.nothomealone.resources.accounts_settings_mobile_about_summary_app_only
import com.nothomealone.resources.accounts_settings_mobile_follow_profile
import com.nothomealone.resources.accounts_settings_mobile_follow_profile_named
import com.nothomealone.resources.accounts_settings_mobile_more_on_web
import com.nothomealone.resources.accounts_settings_mobile_more_on_web_supporting
import com.nothomealone.resources.accounts_settings_mobile_stores_apk
import com.nothomealone.resources.accounts_settings_mobile_stores_fdroid
import com.nothomealone.resources.accounts_settings_mobile_stores_play
import com.nothomealone.resources.accounts_settings_mobile_this_device
import com.nothomealone.resources.common_account_menu_notifications
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_account_menu_sessions
import com.nothomealone.resources.common_account_menu_sign_in_methods
import com.nothomealone.resources.common_account_title
import com.nothomealone.resources.common_recovery_codes_prompt_action
import com.nothomealone.resources.common_recovery_codes_prompt_banner_title
import com.nothomealone.resources.common_recovery_codes_prompt_body
import com.nothomealone.resources.common_second_factor_prompt_action
import com.nothomealone.resources.common_second_factor_prompt_banner_title
import com.nothomealone.resources.common_second_factor_prompt_body
import com.nothomealone.resources.common_settings_family_group
import com.nothomealone.resources.common_settings_sections_backups
import com.nothomealone.resources.common_settings_sections_family
import com.nothomealone.resources.common_settings_sections_modules
import com.nothomealone.resources.common_settings_sections_updates
import com.nothomealone.resources.common_settings_title
import com.nothomealone.resources.common_theme_label
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_blocks
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.ic_hard_drive
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_key_round
import com.nothomealone.resources.ic_languages
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppUpdateSource
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Settings (design 5.1), pushed from the More sheet and the account sheet: [SettingsContent] wired to [viewModel]. */
@Composable
internal fun SettingsScreen(
    navigator: ShellNavigator,
    viewModel: SettingsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val profileRoute = viewModel.profileRoute
    SettingsContent(
        uiState = uiState,
        actions =
            SettingsActions(
                onBack = navigator::back,
                onOpenProfile = profileRoute?.let { route -> { navigator.push(route) } },
                onOpenNotifications = { navigator.push(NotificationSettingsRoute) },
                onOpenSessions = { navigator.push(SessionsRoute) },
                onOpenSignInMethods = { navigator.push(SignInMethodsRoute) },
                onThemeChosen = viewModel::onThemeChosen,
                onLanguageChosen = viewModel::onLanguageChosen,
                onOpenMembers = { navigator.push(MembersRoute) },
                onOpenFamily = { navigator.push(FamilySettingsRoute) },
                onOpenModules = { navigator.push(ModulesSettingsRoute) },
                onOpenBackups = { navigator.push(BackupsRoute) },
                onOpenUpdates = { navigator.push(UpdatesRoute) },
                onOpenOnWeb = viewModel::onOpenOnWeb,
                onOpenAbout = { navigator.push(AboutRoute) },
            ),
    )
}

/** What Settings' rows do: [SettingsScreen] wires them to the ViewModel and the navigator; tests pass only those they follow. */
internal class SettingsActions(
    val onBack: () -> Unit = {},
    /** Null when the shell has no Profile, which hides its row. */
    val onOpenProfile: (() -> Unit)? = {},
    val onOpenNotifications: () -> Unit = {},
    val onOpenSessions: () -> Unit = {},
    val onOpenSignInMethods: () -> Unit = {},
    val onThemeChosen: (ThemeMode) -> Unit = {},
    val onLanguageChosen: (String?) -> Unit = {},
    val onOpenMembers: () -> Unit = {},
    val onOpenFamily: () -> Unit = {},
    val onOpenModules: () -> Unit = {},
    val onOpenBackups: () -> Unit = {},
    val onOpenUpdates: () -> Unit = {},
    /** Opens a web page, by its path on the member's server, in a Custom Tab. */
    val onOpenOnWeb: (path: String) -> Unit = {},
    val onOpenAbout: () -> Unit = {},
)

/**
 * Settings as drawn from [uiState] (designs 5.1 and 5.8): Account, This device, Family with the rows the member
 * may open, none for a Child, and About, each a header over a card of rows; the Theme (5.4) and Language (5.5) sheets open from This device.
 */
@Composable
internal fun SettingsContent(
    uiState: SettingsUiState,
    actions: SettingsActions,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val themeSheet = rememberBottomSheetState()
    val languageSheet = rememberBottomSheetState()
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(
                title = stringResource(Res.string.common_settings_title),
                navigation = { TopBarBackButton(onClick = actions.onBack) },
                modifier = Modifier.fillMaxWidth(),
            )
            Column(
                modifier =
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState())
                        .windowInsetsPadding(WindowInsets.navigationBars)
                        .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space4),
            ) {
                uiState.secondStepBanner?.let { SecondStepAlert(it, actions.onOpenSignInMethods) }
                AccountGroup(actions)
                DeviceGroup(
                    uiState = uiState,
                    onOpenTheme = { scope.launch { themeSheet.show() } },
                    onOpenLanguage = { scope.launch { languageSheet.show() } },
                )
                if (uiState.familyRows.isNotEmpty()) FamilyGroup(uiState.familyRows, actions)
                AboutGroup(uiState, actions)
            }
        }
        ThemeSheet(state = themeSheet, themeMode = uiState.themeMode, onThemeChosen = actions.onThemeChosen)
        AppLanguageSheet(
            state = languageSheet,
            phoneLanguage = uiState.phoneLanguage,
            profileLanguage = uiState.profileLanguage,
            onLanguageChosen = actions.onLanguageChosen,
        )
    }
}

/** The 13.9 alert, as the web's SecondFactorBanner: its button opens Sign-in methods, where the step is finished. */
@Composable
private fun SecondStepAlert(
    banner: SecondStepBanner,
    onOpenSignInMethods: () -> Unit,
) {
    val (title, text, action) =
        when (banner) {
            SecondStepBanner.AddSecondStep -> {
                Triple(
                    Res.string.common_second_factor_prompt_banner_title,
                    Res.string.common_second_factor_prompt_body,
                    Res.string.common_second_factor_prompt_action,
                )
            }

            SecondStepBanner.SaveRecoveryCodes -> {
                Triple(
                    Res.string.common_recovery_codes_prompt_banner_title,
                    Res.string.common_recovery_codes_prompt_body,
                    Res.string.common_recovery_codes_prompt_action,
                )
            }
        }
    Alert(
        text = stringResource(text),
        title = stringResource(title),
        variant = AlertVariant.Warning,
        icon = Res.drawable.ic_shield_alert,
        footer = { Button(text = stringResource(action), onClick = onOpenSignInMethods, variant = ButtonVariant.Secondary) },
        modifier = Modifier.fillMaxWidth().padding(top = NhaSpacing.space4),
    )
}

@Composable
private fun AccountGroup(actions: SettingsActions) {
    SettingsSectionHeader(stringResource(Res.string.common_account_title))
    val profile = stringResource(Res.string.common_account_menu_profile)
    val notifications = stringResource(Res.string.common_account_menu_notifications)
    val sessions = stringResource(Res.string.common_account_menu_sessions)
    val signInMethods = stringResource(Res.string.common_account_menu_sign_in_methods)
    SettingsCard {
        actions.onOpenProfile?.let { open ->
            SettingsRow(Res.drawable.ic_user, profile, onClick = open)
            RowDivider()
        }
        SettingsRow(Res.drawable.ic_bell, notifications, onClick = actions.onOpenNotifications)
        RowDivider()
        SettingsRow(Res.drawable.ic_smartphone, sessions, onClick = actions.onOpenSessions)
        RowDivider()
        SettingsRow(Res.drawable.ic_key_round, signInMethods, onClick = actions.onOpenSignInMethods)
    }
}

@Composable
private fun DeviceGroup(
    uiState: SettingsUiState,
    onOpenTheme: () -> Unit,
    onOpenLanguage: () -> Unit,
) {
    SettingsSectionHeader(stringResource(Res.string.accounts_settings_mobile_this_device))
    val theme = stringResource(Res.string.common_theme_label)
    val themeMode = stringResource(themeName(uiState.themeMode))
    val language = stringResource(Res.string.accounts_profile_language_label)
    val languageChoice =
        when {
            uiState.phoneLanguage != null -> {
                languageName(uiState.phoneLanguage)
            }

            uiState.profileLanguage != null -> {
                stringResource(Res.string.accounts_settings_mobile_follow_profile_named, languageName(uiState.profileLanguage))
            }

            else -> {
                stringResource(Res.string.accounts_settings_mobile_follow_profile)
            }
        }
    SettingsCard {
        SettingsRow(Res.drawable.ic_sun, theme, supportingText = themeMode, onClick = onOpenTheme)
        RowDivider()
        SettingsRow(Res.drawable.ic_languages, language, supportingText = languageChoice, onClick = onOpenLanguage)
    }
}

/**
 * The Family group (designs 5.1 and 5.8): Members, Name and time zone, Modules, Backups and Updates push their
 * screens; "More settings on the web" opens the web's Settings in a Custom Tab.
 */
@Composable
private fun FamilyGroup(
    rows: List<FamilyRow>,
    actions: SettingsActions,
) {
    SettingsSectionHeader(stringResource(Res.string.common_settings_sections_family))
    SettingsCard {
        rows.forEachIndexed { index, row ->
            if (index > 0) RowDivider()
            FamilyRowItem(row, actions)
        }
    }
}

@Composable
private fun FamilyRowItem(
    row: FamilyRow,
    actions: SettingsActions,
) {
    when (row) {
        FamilyRow.Members -> {
            SettingsRow(Res.drawable.ic_users, stringResource(Res.string.accounts_members_title), onClick = actions.onOpenMembers)
        }

        FamilyRow.Family -> {
            SettingsRow(Res.drawable.ic_house, stringResource(Res.string.common_settings_family_group), onClick = actions.onOpenFamily)
        }

        FamilyRow.Modules -> {
            SettingsRow(
                Res.drawable.ic_blocks,
                stringResource(Res.string.common_settings_sections_modules),
                onClick = actions.onOpenModules,
            )
        }

        FamilyRow.Backups -> {
            SettingsRow(
                Res.drawable.ic_hard_drive,
                stringResource(Res.string.common_settings_sections_backups),
                onClick = actions.onOpenBackups,
            )
        }

        FamilyRow.Updates -> {
            SettingsRow(
                Res.drawable.ic_download,
                stringResource(Res.string.common_settings_sections_updates),
                onClick = actions.onOpenUpdates,
            )
        }

        FamilyRow.MoreOnWeb -> {
            SettingsRow(
                Res.drawable.ic_globe,
                stringResource(Res.string.accounts_settings_mobile_more_on_web),
                supportingText = stringResource(Res.string.accounts_settings_mobile_more_on_web_supporting),
                onClick = { actions.onOpenOnWeb(AdminWebPaths.SETTINGS) },
                opensWeb = true,
            )
        }
    }
}

@Composable
private fun AboutGroup(
    uiState: SettingsUiState,
    actions: SettingsActions,
) {
    SettingsSectionHeader(stringResource(Res.string.accounts_settings_mobile_about))
    val title = stringResource(Res.string.accounts_settings_mobile_about_app)
    val store = stringResource(storeName(uiState.updateSource))
    val summary =
        uiState.serverRelease?.let { release ->
            stringResource(Res.string.accounts_settings_mobile_about_summary, uiState.appVersion, store, release)
        } ?: stringResource(Res.string.accounts_settings_mobile_about_summary_app_only, uiState.appVersion, store)
    SettingsCard { SettingsRow(Res.drawable.ic_info, title, supportingText = summary, onClick = actions.onOpenAbout) }
}

/** Where this build comes from, in a word, as About's row says it: Play, F-Droid or APK. */
private fun storeName(source: AppUpdateSource): StringResource =
    when (source) {
        AppUpdateSource.PlayStore -> Res.string.accounts_settings_mobile_stores_play
        AppUpdateSource.FDroid -> Res.string.accounts_settings_mobile_stores_fdroid
        AppUpdateSource.Download -> Res.string.accounts_settings_mobile_stores_apk
    }
