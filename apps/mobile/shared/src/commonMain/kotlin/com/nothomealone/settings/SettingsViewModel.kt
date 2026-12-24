package com.nothomealone.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.familyRows
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.language.AppLanguage
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.platform.AppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.settings.signinmethods.ui.secondStepBanner
import com.nothomealone.shell.AccountScreens
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.updatesInApp
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Settings: the member's account screens and web pages, this phone's theme and language, which are kept on the
 * phone and survive signing out (docs/mobile-app/decisions/0019), the Family group the member may open, and what
 * the settings are set to, at a [SettingsGlance].
 */
class SettingsViewModel(
    private val authRepository: AuthRepository,
    private val devicePreferences: DevicePreferences,
    private val appLanguage: AppLanguage,
    instanceLanguage: InstanceLanguage,
    appInfo: AppInfo,
    private val browserLauncher: BrowserLauncher,
    accountScreens: AccountScreens,
    private val glances: SettingsGlances,
    offlineState: OfflineState,
) : ViewModel() {
    /** The shell's Profile, which the member's row pushes; null hides the row. */
    val profileRoute: Any? = accountScreens.profile?.route

    private val signedIn: Flow<SessionState.SignedIn?> = authRepository.session.map { it as? SessionState.SignedIn }

    @OptIn(ExperimentalCoroutinesApi::class)
    private val profileLanguage: Flow<String?> =
        signedIn.flatMapLatest { session ->
            when {
                session == null -> flowOf(null)

                session.member.language != null -> flowOf(session.member.language)

                // A profile with no language of its own follows the family's default.
                else -> instanceLanguage.defaultLanguage(session.server)
            }
        }

    @OptIn(ExperimentalCoroutinesApi::class)
    private val glance: Flow<SettingsGlance> =
        signedIn
            .map { it?.member?.let(::familyRows) }
            .distinctUntilChanged()
            .flatMapLatest { rows -> if (rows == null) flowOf(SettingsGlance()) else glances.of(rows) }

    private val thisPhone: Flow<ThisPhone> =
        combine(devicePreferences.themeMode, appLanguage.phoneLanguage, profileLanguage, ::ThisPhone)

    val uiState: StateFlow<SettingsUiState> =
        combine(thisPhone, signedIn, glance, offlineState.offline) { phone, session, glance, offline ->
            SettingsUiState(
                member = session?.member,
                photoUrl = session?.member?.avatarUrl?.let { session.server.origin + it },
                themeMode = phone.themeMode,
                phoneLanguage = phone.language,
                profileLanguage = phone.profileLanguage,
                familyRows = session?.member?.let(::familyRows).orEmpty(),
                secondStepBanner = session?.member?.secondStepBanner(),
                glance = glance,
                appVersion = appInfo.versionName,
                updatesInApp = appInfo.updatesInApp(),
                offline = offline != null,
            )
        }.stateIn(
            viewModelScope,
            SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS),
            SettingsUiState(appVersion = appInfo.versionName, updatesInApp = appInfo.updatesInApp()),
        )

    /** Pull to refresh: who the member is and what the settings are set to. */
    suspend fun refresh() {
        authRepository.refreshProfile()
        glances.refresh(uiState.value.familyRows)
    }

    /** Applies at once: the app's root follows [DevicePreferences.themeMode]. */
    fun onThemeChosen(mode: ThemeMode) {
        viewModelScope.launch { devicePreferences.setThemeMode(mode) }
    }

    /** Null follows the profile; a language applies to this phone only, and to Android's per-app language. */
    fun onLanguageChosen(language: String?) {
        viewModelScope.launch { if (language == null) appLanguage.followProfile() else appLanguage.use(language) }
    }

    /** Opens the web's page at [path] on the member's server in a Custom Tab, as "More on the web" does. */
    fun onOpenOnWeb(path: String) {
        val origin = (authRepository.session.value as? SessionState.SignedIn)?.server?.origin ?: return
        browserLauncher.openInTab(origin + path)
    }

    private class ThisPhone(
        val themeMode: ThemeMode,
        val language: String?,
        val profileLanguage: String?,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class SettingsUiState(
    /** Who is signed in; null for a moment, until the session is read. */
    val member: SignedInMember? = null,
    val photoUrl: String? = null,
    val themeMode: ThemeMode = ThemeMode.Auto,
    /** The language chosen on this phone; null follows the profile. */
    val phoneLanguage: String? = null,
    /** The language the profile shows the app in, its own or the family's default; null while unknown. */
    val profileLanguage: String? = null,
    /** The rows of the Family group, as [familyRows] gives them; empty hides the group. */
    val familyRows: List<FamilyRow> = emptyList(),
    /** What an admin must still do before they act as one, which opens Sign-in methods. */
    val secondStepBanner: SecondStepBanner? = null,
    val glance: SettingsGlance = SettingsGlance(),
    val appVersion: String = "",
    /** Whether this build updates from within the app, so Settings has App updates. */
    val updatesInApp: Boolean = false,
    val offline: Boolean = false,
)
