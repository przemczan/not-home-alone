package com.nothomealone.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.familyRows
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.language.AppLanguage
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.settings.signinmethods.ui.secondStepBanner
import com.nothomealone.shell.AccountScreens
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppUpdateSource
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Settings (designs 5.1, 5.4 and 5.5): the member's account screens and web pages, this phone's theme and
 * language, which are kept on the phone and survive signing out (docs/mobile-app/decisions/0019), the
 * family's group the member may open (designs 5.1 and 5.8), and what runs where.
 */
class SettingsViewModel(
    private val authRepository: AuthRepository,
    private val devicePreferences: DevicePreferences,
    private val appLanguage: AppLanguage,
    instanceLanguage: InstanceLanguage,
    versionGate: VersionGate,
    appInfo: AppInfo,
    private val browserLauncher: BrowserLauncher,
    accountScreens: AccountScreens,
) : ViewModel() {
    /** The shell's Profile, which the Profile row pushes; null hides the row. */
    val profileRoute: Any? = accountScreens.profile?.route

    @OptIn(ExperimentalCoroutinesApi::class)
    private val profileLanguage: Flow<String?> =
        authRepository.session.flatMapLatest { session ->
            val signedIn = session as? SessionState.SignedIn
            when {
                signedIn == null -> flowOf(null)

                signedIn.member.language != null -> flowOf(signedIn.member.language)

                // A profile with no language of its own follows the family's default.
                else -> instanceLanguage.defaultLanguage(signedIn.server)
            }
        }

    val uiState: StateFlow<SettingsUiState> =
        combine(
            devicePreferences.themeMode,
            appLanguage.phoneLanguage,
            profileLanguage,
            authRepository.session,
            versionGate.meta,
        ) { themeMode, phoneLanguage, profileLanguage, session, meta ->
            SettingsUiState(
                themeMode = themeMode,
                phoneLanguage = phoneLanguage,
                profileLanguage = profileLanguage,
                familyRows = (session as? SessionState.SignedIn)?.member?.let(::familyRows).orEmpty(),
                secondStepBanner = (session as? SessionState.SignedIn)?.member?.secondStepBanner(),
                appVersion = appInfo.versionName,
                updateSource = AppUpdateSource.of(appInfo),
                serverRelease = meta?.release,
            )
        }.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            SettingsUiState(appVersion = appInfo.versionName, updateSource = AppUpdateSource.of(appInfo)),
        )

    /** Applies at once: the app's root follows [DevicePreferences.themeMode]. */
    fun onThemeChosen(mode: ThemeMode) {
        viewModelScope.launch { devicePreferences.setThemeMode(mode) }
    }

    /** Null follows the profile; a language applies to this phone only, and to Android's per-app language. */
    fun onLanguageChosen(language: String?) {
        viewModelScope.launch { if (language == null) appLanguage.followProfile() else appLanguage.use(language) }
    }

    /**
     * Opens the web's page at [path] on the member's server in a Custom Tab, as the Family group's Backups, Updates
     * and "More settings on the web" do.
     */
    fun onOpenOnWeb(path: String) {
        val origin = (authRepository.session.value as? SessionState.SignedIn)?.server?.origin ?: return
        browserLauncher.openInTab(origin + path)
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class SettingsUiState(
    val themeMode: ThemeMode = ThemeMode.Auto,
    /** The language chosen on this phone; null follows the profile. */
    val phoneLanguage: String? = null,
    /** The language the profile shows the app in, its own or the family's default; null while unknown. */
    val profileLanguage: String? = null,
    /** The rows of the Family group (designs 5.1 and 5.8), as [familyRows] gives them; empty hides the group. */
    val familyRows: List<FamilyRow> = emptyList(),
    /** The 13.9 alert over the groups while an admin still needs a second step, which opens Sign-in methods. */
    val secondStepBanner: SecondStepBanner? = null,
    val appVersion: String = "",
    val updateSource: AppUpdateSource = AppUpdateSource.Download,
    /** The server's release from `/api/meta`; null until a check has answered. */
    val serverRelease: String? = null,
)
