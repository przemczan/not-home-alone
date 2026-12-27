package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.admin.FamilyRow
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.backups.BackupsStates
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.settings.signinmethods.ui.SignInMethodsStates
import com.nothomealone.settings.updates.UpdatesStates
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.mainTabs
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppShareAddress
import com.nothomealone.version.AppSharePage
import com.nothomealone.version.AppUpdateSource
import com.nothomealone.waitFor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals

/** Settings, what opens from its dock, About and the licences, on their contents with fixed states. */
@OptIn(ExperimentalTestApi::class)
class SettingsScreenTest {
    private val events = mutableListOf<String>()

    private val actions =
        SettingsActions(
            onOpenProfile = { panel -> events += listOfNotNull("profile", panel?.name).joinToString(" ") },
            onOpenNotifications = { events += "notifications" },
            onOpenQuietHours = { events += "quiet hours" },
            onOpenNotificationType = { events += "type $it" },
            onOpenSessions = { events += "devices" },
            onOpenSignInMethods = { events += "sign-in methods" },
            onThemeChosen = { events += "theme $it" },
            onLanguageChosen = { events += "language $it" },
            onOpenMembers = { events += "members" },
            onOpenFamily = { events += "family" },
            onOpenBackups = { events += "backups" },
            onOpenUpdates = { events += "updates" },
            onOpenOnWeb = { events += "web $it" },
            onOpenAbout = { events += "about" },
            onOpenAppUpdates = { events += "app updates" },
        )

    private fun row(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.showSettings(uiState: SettingsUiState) {
        setContent { SettingsHost { SettingsContent(uiState = uiState, actions = actions, clock = SettingsStates.clock) } }
        waitForIdle()
    }

    @Test
    fun anAdminsRowsSayWhatTheyAreSetToAndOpenTheirScreens() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            onNode(hasText("Signed in as Anna Nowak, an admin")).assertExists()
            listOf(
                "Anna Nowak" to "Profile, photo and birthday",
                "Notifications" to "Quiet from 22:00 to 07:00",
                "Sign-in methods" to "Passkeys, password and Google",
                "Signed-in devices" to "3",
                "Members" to "5",
                "Family" to "Name, time zone and modules",
                "Backups" to "Last one: 03:00",
                "Server updates" to "Version 1.7.0 is out",
                "More on the web" to "Files, email and the audit log",
                "About NotHomeAlone" to "1.0.0",
            ).forEach { (title, setTo) -> clickOnUiThread(row(title) and hasText(setTo)) }

            assertEquals(
                listOf(
                    "profile",
                    "notifications",
                    "sign-in methods",
                    "devices",
                    "members",
                    "family",
                    "backups",
                    "updates",
                    "web /settings",
                    "about",
                ),
                events,
            )
        }

    @Test
    fun aParentSeesMembersOnlyAndCantFindTheRest() =
        runComposeUiTest {
            showSettings(SettingsStates.tomek)

            onNode(hasText("Signed in as Tomek Nowak")).assertExists()
            onNode(row("Members")).assertExists()
            listOf(
                "Name, time zone and modules",
                "Backups",
                "Server updates",
                "More on the web",
            ).forEach { onNode(hasText(it)).assertDoesNotExist() }

            onNode(hasSetTextAction()).performTextInput("backups")
            waitFor(hasText("No setting matches"))
        }

    @Test
    fun aChildHasNoFamilyRows() =
        runComposeUiTest {
            showSettings(SettingsStates.jan)

            onNode(hasText("Family")).assertDoesNotExist()
            onNode(hasText("Members")).assertDoesNotExist()
            onNode(row("About NotHomeAlone")).assertExists()
        }

    @Test
    fun anAdminWhoStillNeedsASecondStepIsSentToSignInMethods() =
        runComposeUiTest {
            var uiState by mutableStateOf(SettingsStates.tomek.copy(secondStepBanner = SecondStepBanner.AddSecondStep))
            setContent { SettingsHost { SettingsContent(uiState = uiState, actions = actions) } }

            onNode(row("Add a second step")).performClick()
            uiState = uiState.copy(secondStepBanner = SecondStepBanner.SaveRecoveryCodes)
            waitForIdle()
            onNode(row("Finish your second step")).performClick()
            uiState = uiState.copy(secondStepBanner = null)
            waitForIdle()

            onNode(hasText("Finish your second step")).assertDoesNotExist()
            assertEquals(listOf("sign-in methods", "sign-in methods"), events)
        }

    @Test
    fun findingFindsTheSettingsInsideOtherScreens() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)

            onNode(hasSetTextAction()).performTextInput("not")
            waitFor(hasText("Push notifications"))
            onNode(row("Push notifications")).performClick()
            // Its name doesn't hold what is typed, but the screen it is on does.
            onNode(hasSetTextAction()).performTextInput("notif")
            waitFor(hasText("Quiet hours"))
            onNode(row("Quiet hours")).performClick()
            onNode(hasSetTextAction()).performTextInput("birth")
            waitFor(row("Birthday") and hasText("Profile"))
            onNode(row("Birthday") and hasText("Profile")).performClick()
            onNode(hasSetTextAction()).performTextInput("to you")
            waitFor(row("Messages to you") and hasText("Notifications · Chat"))
            onNode(row("Messages to you")).performClick()
            onNode(hasSetTextAction()).performTextInput("modul")
            waitFor(row("Modules") and hasText("Family"))
            onNode(row("Modules") and hasText("Family")).performClick()
            // The option acts once the panel is gone.
            waitForIdle()

            assertEquals(listOf("notifications", "quiet hours", "profile Birthday", "type chat.private-message", "family"), events)
        }

    @Test
    fun onlyABuildThatUpdatesInTheAppHasAppUpdatesWhichFindingFinds() =
        runComposeUiTest {
            var uiState by mutableStateOf(SettingsStates.anna)
            setContent { SettingsHost { SettingsContent(uiState = uiState, actions = actions, clock = SettingsStates.clock) } }
            waitForIdle()
            onNode(row("App updates")).assertDoesNotExist()

            uiState = SettingsStates.anna.copy(updatesInApp = true)
            waitForIdle()
            onNode(row("App updates")).assertExists()
            onNode(hasSetTextAction()).performTextInput("app upd")
            waitFor(row("App updates") and hasText("About"))
            onNode(row("App updates") and hasText("About")).performClick()
            waitForIdle()

            assertEquals(listOf("app updates"), events)
        }

    @Test
    fun aThemeFoundAndPickedAppliesAtOnceAndCloses() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)
            onNode(hasSetTextAction()).performTextInput("them")
            waitFor(row("Theme") and hasText("This phone"))
            onNode(row("Theme") and hasText("This phone")).performClick()
            waitFor(hasText("Only on this phone."))
            onNode(row("Automatic") and hasText("Follows the phone's dark theme")).assertIsSelected()

            onNode(row("Dark")).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Only on this phone.")).fetchSemanticsNodes().isEmpty() }

            assertEquals(listOf("theme ${ThemeMode.Dark}"), events)
        }

    @Test
    fun aLanguagePickedAppliesAtOnceAndCloses() =
        runComposeUiTest {
            showSettings(SettingsStates.anna)
            onNode(row("Language")).performClick()
            waitFor(hasText(LANGUAGE_HINT))
            onNode(row("As in my profile") and hasText("English")).assertIsSelected()

            onNode(row("Polski")).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText(LANGUAGE_HINT)).fetchSemanticsNodes().isEmpty() }

            assertEquals(listOf("language pl"), events)
        }

    private fun ComposeUiTest.showAbout(uiState: () -> AboutUiState) {
        val aboutActions =
            AboutActions(
                onCheckForUpdates = { events += "check" },
                onOpenAppUpdates = { events += "app updates" },
                onOpenServerUpdates = { events += "server updates" },
                onOpenLicences = { events += "licences" },
                onOpenDataLicences = { events += "map data" },
                onOpenPrivacyPolicy = { events += "privacy policy" },
                onCopy = { events += "copy $it" },
            )
        setContent {
            NhaTheme {
                AboutContent(uiState = uiState(), actions = aboutActions, snackbar = rememberSnackbarHostState(), libraryCount = 212)
            }
        }
        waitForIdle()
    }

    @Test
    fun aboutsRowsOpenTheirScreens() =
        runComposeUiTest {
            showAbout { SettingsStates.about.copy(updateSource = AppUpdateSource.Download, maySeeServerUpdates = true) }

            onNode(hasText("App 1.0.0 · Server 1.4.2")).assertExists()
            onNode(row("Licences") and hasText("212")).assertExists()
            listOf("App updates", "Check for updates", "1.4.2 · home.nowak.family", "Licences", "Map data", "Privacy policy")
                .forEach { onNode(row(it)).performScrollTo().performClick() }

            assertEquals(listOf("app updates", "check", "server updates", "licences", "map data", "privacy policy"), events)
        }

    @Test
    fun theShareRowAlsoFoundByTheFieldOpensTheCode() =
        runComposeUiTest {
            var uiState by mutableStateOf(SettingsStates.about)
            setContent {
                NhaTheme {
                    AboutContent(
                        uiState = uiState,
                        actions =
                            AboutActions(
                                onShareApp = { uiState = uiState.copy(sharing = SettingsStates.sharedApk) },
                                onShareAppClosed = { uiState = uiState.copy(sharing = AppSharing.Closed) },
                            ),
                        snackbar = rememberSnackbarHostState(),
                    )
                }
            }
            val code = hasContentDescription("QR code with the app's address")

            onNode(row("Share the app")).performScrollTo().performClick()
            waitFor(code)
            onNode(hasText("Scan the code with an Android phone to download the newest version from GitHub.")).assertExists()
            onNode(hasContentDescription("Close") and hasRole(Role.Button)).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(code).fetchSemanticsNodes().isEmpty() }

            onNode(hasSetTextAction()).performTextInput("share")
            waitFor(row("Share the app") and hasText("Versions"))
            onNode(row("Share the app") and hasText("Versions")).performClick()
            waitFor(code)
        }

    @Test
    fun aStoresBuildOnlySaysWhereItUpdates() =
        runComposeUiTest {
            var uiState by mutableStateOf(SettingsStates.about)
            showAbout { uiState }

            onNode(hasText("Through Google Play")).assertExists()
            onNode(row("App updates")).assertDoesNotExist()
            onNode(hasText("Check for updates")).assertDoesNotExist()
            // Not an admin, so the server's row opens nothing.
            onNode(row("1.4.2 · home.nowak.family")).assertDoesNotExist()

            uiState = uiState.copy(updateSource = AppUpdateSource.FDroid)
            waitForIdle()
            onNode(hasText("Through F-Droid")).assertExists()
        }

    @Test
    fun aboutsOptionsCopyEachVersion() =
        runComposeUiTest {
            showAbout { SettingsStates.about }

            onNode(hasContentDescription("More options")).performClick()
            waitFor(row("v1"))
            listOf("App version" to "1.0.0", "Build" to "Google Play", "Server release" to "1.4.2").forEach { (name, value) ->
                onNode(row(value) and hasText(name)).assertExists()
            }
            onNode(row("home.nowak.family")).performClick()

            assertEquals(listOf("copy home.nowak.family"), events)
        }

    @Test
    fun thePrivacyPolicyOpensInTheAppsLanguage() {
        assertEquals("https://notnullsoft.pl/pl/nothomealone/privacy-policy/", privacyPolicyUrl("pl"))
        assertEquals("https://notnullsoft.pl/nothomealone/privacy-policy/", privacyPolicyUrl("en"))
        assertEquals("https://notnullsoft.pl/nothomealone/privacy-policy/", privacyPolicyUrl("de"))
    }

    private fun ComposeUiTest.showLicences(
        libraries: List<OpenSourceLibrary>?,
        unavailable: Boolean = false,
    ) {
        setContent {
            NhaTheme { LicencesContent(libraries, onBack = {}, onOpen = { events += "open $it" }, unavailable = unavailable) }
        }
        waitForIdle()
    }

    @Test
    fun aLibraryFoundOpensWithItsLicenceAndItsPages() =
        runComposeUiTest {
            showLicences(SettingsStates.libraries)

            onNode(hasText("9 libraries")).assertExists()
            onNode(row("2 more in A")).assertExists()
            onNode(hasSetTextAction()).performTextInput("coil")
            waitFor(row("Coil"))
            onNode(row("Coil")).performClick()
            waitFor(row("Open its website"))
            onNode(hasText(SettingsStates.LICENCE_TEXT)).assertExists()
            onNode(row("Read the licence")).performClick()
            onNode(row("Open its website")).performClick()

            assertEquals(listOf("open https://spdx.org/licenses/Apache-2.0.html", "open https://coil-kt.github.io/coil"), events)
        }

    @Test
    fun licencesMissingFromTheBuildSaySo() =
        runComposeUiTest {
            showLicences(libraries = null, unavailable = true)

            onNode(hasText("The licences couldn't be read from this build of the app.")).assertExists()
            onNode(hasSetTextAction()).assertDoesNotExist()
        }

    @Test
    fun theSourcesOfTheMapOpenWithTheirLicenceAndPage() =
        runComposeUiTest {
            setContent { NhaTheme { DataLicencesContent(onBack = {}, onOpen = { events += "open $it" }) } }
            waitForIdle()

            listOf("© OpenStreetMap contributors", "Protomaps").forEach { source ->
                onNode(row(source)).performClick()
                waitFor(row("Open its website"))
                onNode(row("Open its website")).performClick()
                onNode(hasContentDescription("Close")).performClick()
                waitUntil(timeoutMillis = 5_000) { onAllNodes(row("Open its website")).fetchSemanticsNodes().isEmpty() }
            }

            assertEquals(listOf("open https://www.openstreetmap.org/copyright", "open https://protomaps.com"), events)
        }

    private companion object {
        const val LANGUAGE_HINT = "Only on this phone. Notifications stay in your profile's language."
    }
}

/** Draws a main screen's [content] in the theme of [mode] over the shell's tabs, of which More leads to Settings. */
@Composable
internal fun SettingsHost(
    mode: ThemeMode = ThemeMode.Light,
    content: @Composable () -> Unit,
) {
    NhaTheme(mode) { CompositionLocalProvider(LocalMainTabs provides mainTabs(selected = "More"), content = content) }
}

/** Anna, an admin, as the design draws Settings, and the others who see less of it. */
internal object SettingsStates {
    const val LICENCE_TEXT =
        "Licensed under the Apache License, Version 2.0. You may use, copy and change this library if you keep its notices."

    /** The morning after [BackupsStates.healthy]'s snapshot. */
    val clock = PhoneClock(zone = TimeZone.of("Europe/Warsaw"), today = LocalDate(2026, 12, 18))

    val anna =
        SettingsUiState(
            member = SignedInMember("anna", "Anna Nowak", isAdmin = true, role = MemberRole.Parent, colour = "teal"),
            themeMode = ThemeMode.Auto,
            phoneLanguage = null,
            profileLanguage = "en",
            familyRows = FamilyRow.entries,
            glance =
                SettingsGlance(
                    notifications = NotificationSettingsStates.anna,
                    signInMethods = SignInMethodsStates.anna,
                    devices = 3,
                    members = 5,
                    backups = BackupsStates.healthy,
                    updates = UpdatesStates.newer,
                ),
            appVersion = "1.0.0",
        )

    /** Tomek, a Parent who isn't an admin: Members only. */
    val tomek =
        anna.copy(
            member = SignedInMember("tomek", "Tomek Nowak", isAdmin = false, role = MemberRole.Parent, colour = "blue"),
            familyRows = listOf(FamilyRow.Members),
            glance = anna.glance.copy(signInMethods = SignInMethodsStates.tomek, devices = 1, backups = null, updates = null),
        )

    /** Jan, a Child: no Family rows. */
    val jan =
        tomek.copy(
            member = SignedInMember("jan", "Jan Nowak", isAdmin = false, role = MemberRole.Child, colour = "green"),
            familyRows = emptyList(),
        )

    val about =
        AboutUiState(
            appVersion = "1.0.0",
            updateSource = AppUpdateSource.PlayStore,
            server = "home.nowak.family",
            serverRelease = "1.4.2",
            apiVersion = "v1",
        )

    val sharedApk =
        AppSharing.Ready(
            AppShareAddress(
                "https://github.com/przemczan/not-home-alone/releases/download/web-1.30.0_mobile-0.11.0/nothomealone-0.11.0.apk",
                AppSharePage.NewestApk,
            ),
        )

    /** More than five under A, which fold, and one that starts with no letter. */
    val libraries =
        listOf("Accompanist", "Activity Compose", "Annotation", "AppCompat", "Atomicfu", "Autofill", "Ayatana", "Coil", "2D Graphics").map {
            OpenSourceLibrary(
                name = it,
                licences = listOf("Apache License 2.0"),
                licenceUrl = "https://spdx.org/licenses/Apache-2.0.html",
                website = "https://coil-kt.github.io/coil",
                licenceText = LICENCE_TEXT,
            )
        }
}
