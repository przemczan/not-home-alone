package com.nothomealone.settings

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.admin.FamilyRow
import com.nothomealone.auth.MetaCheck
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.language.AppLanguage
import com.nothomealone.language.InstanceLanguage
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.JvmSystemAppLocales
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.profile.ProfileScreenEntry
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.shell.AccountScreens
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.VersionGate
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

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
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
                versionGate = VersionGate(MetaCheck(fixture.client)),
                appInfo = testAppInfo,
                browserLauncher = browser,
                accountScreens = AccountScreens { listOf(ProfileScreenEntry, SettingsScreenEntry) },
            )
        return Model(model, fixture, preferences)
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
            assertEquals(ProfileRoute, model().model.profileRoute)
        }
}
