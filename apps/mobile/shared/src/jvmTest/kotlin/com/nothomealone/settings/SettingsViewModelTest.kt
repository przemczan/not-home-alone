package com.nothomealone.settings

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.members.FakeAdminRepository
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.language.AppLanguage
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.JvmSystemAppLocales
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.profile.ProfileScreenEntry
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.backups.BackupsStates
import com.nothomealone.settings.backups.FakeBackupsRepository
import com.nothomealone.settings.notifications.FakeNotificationSettingsRepository
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.sessions.FakeSessionsRepository
import com.nothomealone.settings.sessions.SessionsStates
import com.nothomealone.settings.signinmethods.ui.FakeSignInMethodsRepository
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.settings.signinmethods.ui.SignInMethodsStates
import com.nothomealone.settings.updates.FakeUpdatesRepository
import com.nothomealone.settings.updates.UpdatesStates
import com.nothomealone.shell.AccountScreens
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.StartedViewModels
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okio.Path.Companion.toOkioPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
class SettingsViewModelTest {
    private val directory = Files.createTempDirectory("settings-view-model-test")
    private val preferencesFile = directory.resolve("device_preferences.preferences_pb")
    private val systemAppLocales = JvmSystemAppLocales()
    private val opened = mutableListOf<String>()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return true
            }

            override fun openExternally(url: String) = true
        }

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    /** This phone's preferences in [preferencesFile], as a new start of the app reads them. */
    private fun devicePreferences(scope: CoroutineScope) =
        DevicePreferences(PreferenceDataStoreFactory.createWithPath(scope = scope) { preferencesFile.toOkioPath() })

    private class Model(
        val model: SettingsViewModel,
        val fixture: SignedInFixture,
        val devicePreferences: DevicePreferences,
    )

    private suspend fun TestScope.model(
        isAdmin: Boolean = true,
        preferencesScope: CoroutineScope = backgroundScope,
        secondFactorEnrolmentRequired: Boolean = false,
        recoveryCodesRequired: Boolean = false,
    ): Model {
        val fixture = SignedInFixture(backgroundScope, directory, isAdmin = isAdmin)
        fixture.secondFactorEnrolmentRequired = secondFactorEnrolmentRequired
        fixture.recoveryCodesRequired = recoveryCodesRequired
        fixture.signIn()
        val preferences = devicePreferences(preferencesScope)
        val model =
            SettingsViewModel(
                authRepository = fixture.auth,
                devicePreferences = preferences,
                appLanguage = AppLanguage(preferences, systemAppLocales),
                instanceLanguage = InstanceLanguage(QueryCache(), fixture.client),
                appInfo = testAppInfo,
                browserLauncher = browser,
                accountScreens = AccountScreens { listOf(ProfileScreenEntry, SettingsScreenEntry) },
                glances =
                    SettingsGlances(
                        notifications = FakeNotificationSettingsRepository(NotificationSettingsStates.anna),
                        signInMethods = FakeSignInMethodsRepository(SignInMethodsStates.anna),
                        sessions = FakeSessionsRepository(SessionsStates.anna, mutableListOf()),
                        admin = FakeAdminRepository(),
                        backups = FakeBackupsRepository(),
                        updates = FakeUpdatesRepository(),
                    ),
                offlineState = OfflineState(JvmNetworkMonitor()),
            )
        return Model(viewModels.add(model), fixture, preferences)
    }

    /** The next state [loaded] says is ready: the phone's preferences are read from disk as the state is made. */
    private suspend fun ReceiveTurbine<SettingsUiState>.awaitState(loaded: (SettingsUiState) -> Boolean): SettingsUiState {
        while (true) {
            val state = awaitItem()
            if (loaded(state)) return state
        }
    }

    @Test
    fun anAdminSeesTheWholeFamilyGroup() =
        runTest {
            model(isAdmin = true).model.uiState.test {
                assertEquals(FamilyRow.entries, awaitState { it.profileLanguage != null }.familyRows)
            }
        }

    @Test
    fun aParentSeesMembersOnly() =
        runTest {
            model(isAdmin = false).model.uiState.test {
                assertEquals(listOf(FamilyRow.Members), awaitState { it.profileLanguage != null }.familyRows)
            }
        }

    @Test
    fun anAdminWhoStillNeedsASecondStepSeesMembersOnly() =
        runTest {
            model(secondFactorEnrolmentRequired = true).model.uiState.test {
                assertEquals(listOf(FamilyRow.Members), awaitState { it.profileLanguage != null }.familyRows)
            }
        }

    @Test
    fun anAdminsRowsSayWhatTheServerSaysTheyAreSetTo() =
        runTest {
            model().model.uiState.test {
                val glance = awaitState { it.glance.members != null }.glance

                assertEquals(NotificationSettingsStates.anna, glance.notifications)
                assertEquals(SessionsStates.anna.size, glance.devices)
                assertEquals(BackupsStates.healthy, glance.backups)
                assertEquals(UpdatesStates.newer, glance.updates)
            }
        }

    @Test
    fun aParentsRowsDontAskForWhatOnlyAnAdminMaySee() =
        runTest {
            model(isAdmin = false).model.uiState.test {
                val glance = awaitState { it.glance.members != null }.glance

                assertNull(glance.backups)
                assertNull(glance.updates)
            }
        }

    @Test
    fun followingTheProfileNamesTheProfilesLanguage() =
        runTest {
            model().model.uiState.test {
                val state = awaitState { it.profileLanguage != null }
                assertNull(state.phoneLanguage)
                assertEquals("pl", state.profileLanguage)
            }
        }

    @Test
    fun choosingDarkKeepsItOnThisPhone() =
        runTest {
            val settings = model()
            settings.model.uiState.test {
                assertEquals(ThemeMode.Auto, awaitState { it.profileLanguage != null }.themeMode)

                settings.model.onThemeChosen(ThemeMode.Dark)

                awaitState { it.themeMode == ThemeMode.Dark }
            }
            assertEquals(ThemeMode.Dark, settings.devicePreferences.themeMode.first())
        }

    @Test
    fun theThemeSurvivesSigningOutAndANewStart() =
        runTest {
            val firstStart = CoroutineScope(Job())
            val settings = model(preferencesScope = firstStart)
            settings.model.uiState.test {
                settings.model.onThemeChosen(ThemeMode.Dark)
                awaitState { it.themeMode == ThemeMode.Dark }
            }

            settings.fixture.auth.signOut()
            // DataStore allows one instance per file at a time: the first start's closes with its scope.
            firstStart.cancel()

            assertEquals(ThemeMode.Dark, devicePreferences(backgroundScope).themeMode.first())
        }

    @Test
    fun aLanguageChosenHereAppliesToThisPhone() =
        runTest {
            val settings = model()
            settings.model.uiState.test {
                settings.model.onLanguageChosen("en")
                awaitState { it.phoneLanguage == "en" }

                settings.model.onLanguageChosen(null)
                awaitState { it.phoneLanguage == null }
            }
        }

    @Test
    fun aWebPageOpensOnTheServerInATab() =
        runTest {
            val settings = model()

            settings.model.onOpenOnWeb(AdminWebPaths.BACKUPS)

            assertEquals(listOf("https://home.example/settings/backups"), opened)
        }

    @Test
    fun anAdminWhoStillNeedsASecondStepIsToldAtTheTop() =
        runTest {
            model(secondFactorEnrolmentRequired = true).model.uiState.test {
                assertEquals(SecondStepBanner.AddSecondStep, awaitState { it.profileLanguage != null }.secondStepBanner)
            }
        }

    @Test
    fun anAdminWithNoRecoveryCodesIsToldToSaveThem() =
        runTest {
            model(recoveryCodesRequired = true).model.uiState.test {
                assertEquals(SecondStepBanner.SaveRecoveryCodes, awaitState { it.profileLanguage != null }.secondStepBanner)
            }
        }

    @Test
    fun noAlertShowsOnceTheSecondStepIsDone() =
        runTest {
            model().model.uiState.test {
                assertNull(awaitState { it.profileLanguage != null }.secondStepBanner)
            }
        }

    @Test
    fun theProfileRowPushesTheShellsProfile() =
        runTest {
            assertEquals(ProfileRoute(), model().model.profileRoute)
        }
}
