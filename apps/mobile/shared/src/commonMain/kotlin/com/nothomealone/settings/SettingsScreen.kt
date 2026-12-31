package com.nothomealone.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.BackupsRoute
import com.nothomealone.admin.FamilySettingsRoute
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.UpdatesRoute
import com.nothomealone.applock.LockAgain
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.profile.ProfilePanel
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_recovery_codes_text
import com.nothomealone.resources.accounts_settings_mobile_second_step_text
import com.nothomealone.resources.accounts_settings_mobile_signed_in_as
import com.nothomealone.resources.accounts_settings_mobile_signed_in_as_admin
import com.nothomealone.resources.common_recovery_codes_prompt_banner_title
import com.nothomealone.resources.common_second_factor_prompt_banner_title
import com.nothomealone.resources.common_settings_title
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.resources.mobile_app_lock_prompt_switch_off
import com.nothomealone.resources.mobile_app_lock_prompt_switch_on
import com.nothomealone.resources.mobile_app_lock_setting_failed
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindSettingRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.components.foundSettingsPanel
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.flow.collectLatest
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Settings, a main screen in More: [SettingsContent] wired to [viewModel]. */
@Composable
internal fun SettingsScreen(
    navigator: ShellNavigator,
    viewModel: SettingsViewModel = koinViewModel(),
    appLockViewModel: AppLockSettingViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val profileRoute = viewModel.profileRoute
    val appLock by appLockViewModel.setting.collectAsStateWithLifecycle()
    val switchOnTitle = stringResource(Res.string.mobile_app_lock_prompt_switch_on)
    val switchOffTitle = stringResource(Res.string.mobile_app_lock_prompt_switch_off)
    val snackbar = rememberSnackbarHostState()
    val switchFailed by rememberUpdatedState(stringResource(Res.string.mobile_app_lock_setting_failed))
    LaunchedEffect(appLockViewModel, snackbar) { appLockViewModel.switchFailures.collectLatest { snackbar.show(switchFailed) } }
    LifecycleResumeEffect(appLockViewModel) {
        appLockViewModel.lookForScreenLock()
        onPauseOrDispose {}
    }
    SettingsContent(
        uiState = uiState,
        appLock = appLock,
        snackbar = snackbar,
        actions =
            SettingsActions(
                onRefresh = viewModel::refresh,
                onOpenProfile =
                    profileRoute?.let { route -> { panel -> navigator.push(if (panel == null) route else ProfileRoute(panel.name)) } },
                onOpenNotifications = { navigator.push(NotificationSettingsRoute()) },
                onOpenQuietHours = { navigator.push(NotificationSettingsRoute(quietHours = true)) },
                onOpenNotificationType = { navigator.push(NotificationSettingsRoute(type = it)) },
                onOpenSessions = { navigator.push(SessionsRoute) },
                onOpenSignInMethods = { navigator.push(SignInMethodsRoute) },
                onThemeChosen = viewModel::onThemeChosen,
                onLanguageChosen = viewModel::onLanguageChosen,
                onAppLockSwitched = { on -> appLockViewModel.onSwitched(on, if (on) switchOnTitle else switchOffTitle) },
                onLockAgainChosen = appLockViewModel::onLockAgainChosen,
                onOpenPhoneSettings = appLockViewModel::onOpenPhoneSettings,
                onOpenMembers = { navigator.push(MembersRoute) },
                onOpenFamily = { navigator.push(FamilySettingsRoute) },
                onOpenBackups = { navigator.push(BackupsRoute) },
                onOpenUpdates = { navigator.push(UpdatesRoute) },
                onOpenOnWeb = viewModel::onOpenOnWeb,
                onOpenAbout = { navigator.push(AboutRoute) },
                onOpenAppUpdates = { navigator.push(AppUpdatesRoute) },
            ),
    )
}

/** What Settings' rows do: [SettingsScreen] wires them to the ViewModel and the navigator; tests pass only those they follow. */
internal class SettingsActions(
    val onRefresh: suspend () -> Unit = {},
    /** Opens Profile, on the panel of a setting found; null when the shell has no Profile, which hides its row. */
    val onOpenProfile: ((ProfilePanel?) -> Unit)? = {},
    val onOpenNotifications: () -> Unit = {},
    val onOpenQuietHours: () -> Unit = {},
    /** Opens Notifications on a type, as the server names it. */
    val onOpenNotificationType: (String) -> Unit = {},
    val onOpenSessions: () -> Unit = {},
    val onOpenSignInMethods: () -> Unit = {},
    val onThemeChosen: (ThemeMode) -> Unit = {},
    val onLanguageChosen: (String?) -> Unit = {},
    val onAppLockSwitched: (Boolean) -> Unit = {},
    val onLockAgainChosen: (LockAgain) -> Unit = {},
    /** Opens the phone's own settings, to set the screen lock the app lock needs. */
    val onOpenPhoneSettings: () -> Unit = {},
    val onOpenMembers: () -> Unit = {},
    val onOpenFamily: () -> Unit = {},
    val onOpenBackups: () -> Unit = {},
    val onOpenUpdates: () -> Unit = {},
    /** Opens a web page, by its path on the member's server, in a Custom Tab. */
    val onOpenOnWeb: (path: String) -> Unit = {},
    val onOpenAbout: () -> Unit = {},
    val onOpenAppUpdates: () -> Unit = {},
)

/**
 * Settings as drawn from [uiState]: the member's account, this phone, the Family rows they may open, none for a
 * Child, and About. The dock finds a setting, and the theme, the language and the [appLock] open from it; that one is null
 * where the app has none.
 */
@Composable
internal fun SettingsContent(
    uiState: SettingsUiState,
    actions: SettingsActions,
    clock: PhoneClock = PhoneClock(),
    appLock: AppLockSetting? = null,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    var open by rememberSaveable { mutableStateOf<SettingsPanel?>(null) }
    val find = rememberFindText()
    val sections = settingsSections(uiState, actions, clock, appLock, onOpenPanel = { open = it })
    ScreenLayout(
        title = stringResource(Res.string.common_settings_title),
        status = settingsStatus(uiState),
        dock = { dock ->
            MainScreenDock(
                state = dock,
                panel =
                    screenPanel {
                        open?.let { settingsPanel(it, uiState, appLock, actions, onClose = { open = null }) }
                            ?: if (find.open) foundSettingsPanel(find, sections.flatMap { it.found() }) else null
                    },
                snackbar = snackbar,
            ) { FindSettingRow(find) }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                uiState.secondStepBanner?.let { SecondStepWarning(it, actions.onOpenSignInMethods) }
                sections.forEach { SettingsSectionRows(it) }
            }
        }
    }
}

@Composable
private fun settingsStatus(uiState: SettingsUiState): ScreenStatus? =
    when {
        uiState.offline -> {
            offlineStatus()
        }

        uiState.member == null -> {
            null
        }

        else -> {
            val signedInAs =
                if (uiState.member.isAdmin) {
                    Res.string.accounts_settings_mobile_signed_in_as_admin
                } else {
                    Res.string.accounts_settings_mobile_signed_in_as
                }
            ScreenStatus(stringResource(signedInAs, uiState.member.displayName))
        }
    }

@Composable
private fun settingsPanel(
    panel: SettingsPanel,
    uiState: SettingsUiState,
    appLock: AppLockSetting?,
    actions: SettingsActions,
    onClose: () -> Unit,
): DockPanel? =
    when (panel) {
        SettingsPanel.Theme -> themePanel(uiState.themeMode, actions.onThemeChosen, onClose)
        SettingsPanel.Language -> languagePanel(uiState.phoneLanguage, uiState.profileLanguage, actions.onLanguageChosen, onClose)
        SettingsPanel.AppLock -> appLock?.let { appLockPanel(it, actions, onClose) }
    }

/** What an admin must finish before they act as one, as the web's SecondFactorBanner: it opens Sign-in methods, where they do. */
@Composable
private fun SecondStepWarning(
    banner: SecondStepBanner,
    onOpenSignInMethods: () -> Unit,
) {
    val (title, text) =
        when (banner) {
            SecondStepBanner.AddSecondStep -> {
                Res.string.common_second_factor_prompt_banner_title to Res.string.accounts_settings_mobile_second_step_text
            }

            SecondStepBanner.SaveRecoveryCodes -> {
                Res.string.common_recovery_codes_prompt_banner_title to Res.string.accounts_settings_mobile_recovery_codes_text
            }
        }
    WarningRow(
        title = stringResource(title),
        text = stringResource(text),
        icon = Res.drawable.ic_shield_alert,
        onClick = onOpenSignInMethods,
    )
}
