package com.nothomealone.settings

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.admin.FamilyRow
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppUpdateSource
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** Settings (5.1), its sheets (5.4, 5.5) and About (5.7), on their contents with fixed states. */
@OptIn(ExperimentalTestApi::class)
class SettingsScreenTest {
    private val events = mutableListOf<String>()

    private val actions =
        SettingsActions(
            onOpenSignInMethods = { events += "sign-in methods" },
            onThemeChosen = { events += "theme $it" },
            onLanguageChosen = { events += "language $it" },
            onOpenMembers = { events += "members" },
            onOpenFamily = { events += "family" },
            onOpenModules = { events += "modules" },
            onOpenBackups = { events += "backups" },
            onOpenUpdates = { events += "updates" },
            onOpenOnWeb = { events += "web $it" },
        )

    @Test
    fun signInMethodsOpensItsScreen() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            onNode(hasText("Sign-in methods") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("sign-in methods"), events)
        }

    @Test
    fun anAdminWhoStillNeedsASecondStepIsSentToSignInMethods() =
        runComposeUiTest {
            showSettings(SettingsStates.anna.copy(secondStepBanner = SecondStepBanner.AddSecondStep))

            onNode(hasText("Add a second step")).assertExists()
            onNode(hasText("Add a passkey or app") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("sign-in methods"), events)
        }

    @Test
    fun anAdminWithNoRecoveryCodesIsToldToSaveThem() =
        runComposeUiTest {
            showSettings(SettingsStates.anna.copy(secondStepBanner = SecondStepBanner.SaveRecoveryCodes))

            onNode(hasText("Finish your second step")).assertExists()
            onNode(hasText("Save your recovery codes") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("sign-in methods"), events)
        }

    @Test
    fun noAlertShowsWithTheSecondStepDone() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            onNode(hasText("Add a second step")).assertDoesNotExist()
            onNode(hasText("Finish your second step")).assertDoesNotExist()
        }

    private fun ComposeUiTest.showSettings(uiState: SettingsUiState) {
        setContent { NhaTheme { SettingsContent(uiState = uiState, actions = actions) } }
        waitForIdle()
    }

    @Test
    fun settingsShowsItsGroupsAndRows() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            listOf("ACCOUNT", "THIS DEVICE", "FAMILY", "ABOUT").forEach { onNode(hasText(it)).assertExists() }
            listOf("Profile", "Notifications", "Sessions", "Sign-in methods", "Theme", "Language", "About NotHomeAlone")
                .forEach { onNode(hasText(it) and hasRole(Role.Button)).assertExists() }
            onNode(hasText("Follow my profile (English)")).assertExists()
            onNode(hasText("App 1.0.0 (Play) · Server 1.4.2")).assertExists()
        }

    @Test
    fun anAdminsFamilyGroupOpensEachScreenAndWebPage() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            onNode(hasText("FAMILY")).assertExists()
            onNode(hasText("Files, email, sign-in providers and the audit log")).assertExists()
            listOf("Members", "Name and time zone", "Modules", "Backups", "Updates", "More settings on the web").forEach {
                onNode(hasText(it) and hasRole(Role.Button)).performScrollTo().performClick()
            }

            assertEquals(listOf("members", "family", "modules", "backups", "updates", "web /settings"), events)
        }

    @Test
    fun aParentsFamilyGroupHoldsMembersOnly() =
        runComposeUiTest {
            showSettings(SettingsStates.tomek)

            onNode(hasText("FAMILY")).assertExists()
            onNode(hasText("Members") and hasRole(Role.Button)).performScrollTo().performClick()
            listOf("Name and time zone", "Modules", "Backups", "Updates", "More settings on the web").forEach {
                onNode(hasText(it)).assertDoesNotExist()
            }

            assertEquals(listOf("members"), events)
        }

    @Test
    fun anAdminWhoStillNeedsASecondStepSeesMembersOnlyUnderTheAlert() =
        runComposeUiTest {
            showSettings(SettingsStates.tomek.copy(secondStepBanner = SecondStepBanner.AddSecondStep))

            onNode(hasText("Add a second step")).assertExists()
            onNode(hasText("Members") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Modules")).assertDoesNotExist()
        }

    @Test
    fun aChildHasNoFamilyGroup() =
        runComposeUiTest {
            showSettings(SettingsStates.jan)

            onNode(hasText("FAMILY")).assertDoesNotExist()
            onNode(hasText("Members")).assertDoesNotExist()
            onNode(hasText("About NotHomeAlone") and hasRole(Role.Button)).assertExists()
        }

    @Test
    fun theThemeSheetAppliesTheChoiceAndCloses() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)
            onNode(hasText("Theme") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Applies to this phone only."))
            onNode(hasText("Auto") and isSelectable()).assertIsSelected()

            onNode(hasText("Dark") and isSelectable()).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Applies to this phone only.")).fetchSemanticsNodes().isEmpty() }

            assertEquals(listOf("theme ${ThemeMode.Dark}"), events)
        }

    @Test
    fun theLanguageSheetListsFollowMyProfileAndTheAppsLanguages() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)
            onNode(hasText("Language") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Notifications and push stay in your profile's language."))

            val choices = onAllNodes(isSelectable()).fetchSemanticsNodes().size
            assertEquals(3, choices)
            onNode(hasText("Follow my profile") and isSelectable()).assertIsSelected()
            onNode(hasText("English") and isSelectable() and !hasText("Follow my profile")).assertExists()
            onNode(hasText("Polski") and isSelectable()).performClick()
            waitUntil(timeoutMillis = 5_000) {
                onAllNodes(hasText("Notifications and push stay in your profile's language.")).fetchSemanticsNodes().isEmpty()
            }

            assertEquals(listOf("language pl"), events)
        }

    @Test
    fun aboutShowsWhatRunsWhere() =
        runComposeUiTest {
            showAbout(SettingsStates.about.copy(updateSource = AppUpdateSource.PlayStore))

            listOf("1.0.0", "Google Play", "Through Google Play", "home.nowak.family", "1.4.2", "v1", "Open-source licences")
                .forEach { onNode(hasText(it), useUnmergedTree = true).assertExists() }
            onNode(hasText("Check for updates")).assertDoesNotExist()
        }

    @Test
    fun onlyTheApkBuildChecksForUpdates() =
        runComposeUiTest {
            var uiState by mutableStateOf(SettingsStates.about.copy(updateSource = AppUpdateSource.Download))
            setContent {
                NhaTheme {
                    AboutContent(
                        uiState = uiState,
                        actions =
                            AboutActions(
                                onCheckForUpdates = { events += "check" },
                                onOpenAppUpdates = { events += "app updates" },
                            ),
                        snackbar = rememberSnackbarHostState(),
                    )
                }
            }
            waitForIdle()
            onNode(hasText("Direct download"), useUnmergedTree = true).assertExists()
            onNode(hasText("App updates") and hasRole(Role.Button)).performClick()
            onNode(hasText("Check for updates") and hasRole(Role.Button)).performClick()
            assertEquals(listOf("app updates", "check"), events)

            uiState = uiState.copy(updateSource = AppUpdateSource.FDroid)
            waitForIdle()

            onNode(hasText("Check for updates")).assertDoesNotExist()
            onNode(hasText("App updates")).assertDoesNotExist()
            onNode(hasText("Through F-Droid"), useUnmergedTree = true).assertExists()

            uiState = uiState.copy(updateSource = AppUpdateSource.PlayStore)
            waitForIdle()

            onNode(hasText("App updates")).assertDoesNotExist()
        }

    @Test
    fun aLongPressCopiesAValue() =
        runComposeUiTest {
            showAbout(SettingsStates.about)

            onNode(hasText("home.nowak.family")).performTouchInput { longClick() }
            waitForIdle()

            assertEquals(listOf("copy home.nowak.family"), events)
        }

    @Test
    fun aboutOpensThePrivacyPolicy() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    AboutContent(
                        uiState = SettingsStates.about,
                        actions = AboutActions(onOpenPrivacyPolicy = { events += "privacy policy" }),
                        snackbar = rememberSnackbarHostState(),
                    )
                }
            }
            waitForIdle()

            onNode(hasText("Privacy policy") and hasRole(Role.Button)).performScrollTo().performClick()

            assertEquals(listOf("privacy policy"), events)
        }

    @Test
    fun thePrivacyPolicyOpensInTheAppsLanguage() {
        assertEquals("https://notnullsoft.pl/pl/nothomealone/privacy-policy/", privacyPolicyUrl("pl"))
        assertEquals("https://notnullsoft.pl/nothomealone/privacy-policy/", privacyPolicyUrl("en"))
        assertEquals("https://notnullsoft.pl/nothomealone/privacy-policy/", privacyPolicyUrl("de"))
    }

    @Test
    fun theLicencesListEachLibraryAndOpenItsLicence() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    LicencesContent(
                        libraries =
                            listOf(
                                OpenSourceLibrary("Koin", listOf("Apache License 2.0"), "https://spdx.org/licenses/Apache-2.0.html"),
                            ),
                        onBack = {},
                        onOpen = { events += "open $it" },
                    )
                }
            }
            waitForIdle()

            onNode(hasText("Apache License 2.0")).assertExists()
            onNode(hasText("Koin") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("open https://spdx.org/licenses/Apache-2.0.html"), events)
        }

    @Test
    fun theDataLicencesOpenTheirPages() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    DataLicencesContent(onBack = {}, onOpen = { events += "open $it" })
                }
            }
            waitForIdle()

            onNode(hasText("Map data under the Open Database License (ODbL)")).assertExists()
            onNode(hasText("© OpenStreetMap contributors") and hasRole(Role.Button)).performClick()
            onNode(hasText("Protomaps") and hasRole(Role.Button)).performClick()

            assertEquals(listOf("open https://www.openstreetmap.org/copyright", "open https://protomaps.com"), events)
        }

    private fun ComposeUiTest.showAbout(uiState: AboutUiState) {
        setContent {
            NhaTheme {
                AboutContent(
                    uiState = uiState,
                    actions = AboutActions(onCopy = { events += "copy $it" }),
                    snackbar = rememberSnackbarHostState(),
                )
            }
        }
        waitForIdle()
    }
}

/** Anna, an admin, as on the design's Settings boards, and the others 5.8 draws. */
internal object SettingsStates {
    val anna =
        SettingsUiState(
            themeMode = ThemeMode.Auto,
            phoneLanguage = null,
            profileLanguage = "en",
            familyRows = FamilyRow.entries,
            appVersion = "1.0.0",
            updateSource = AppUpdateSource.PlayStore,
            serverRelease = "1.4.2",
        )

    /** Tomek, a Parent who isn't an admin (design 5.8): Members only. */
    val tomek = anna.copy(familyRows = listOf(FamilyRow.Members))

    /** Jan, a Child: no Family group. */
    val jan = anna.copy(familyRows = emptyList())

    val about =
        AboutUiState(
            appVersion = "1.0.0",
            updateSource = AppUpdateSource.PlayStore,
            server = "home.nowak.family",
            serverRelease = "1.4.2",
            apiVersion = "v1",
        )
}
