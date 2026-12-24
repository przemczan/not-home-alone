package com.nothomealone.profile

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import coil3.ImageLoader
import coil3.SingletonImageLoader
import com.nothomealone.SystemBack
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** The profile's rows and what opens from its dock, on [ProfileContent] with fixed states. */
@OptIn(ExperimentalTestApi::class)
class ProfileScreenTest {
    private val systemBack = SystemBack()
    private val events = mutableListOf<String>()
    private var uiState by mutableStateOf(ProfileContentStates.loaded(ProfileContentStates.anna))

    private val actions =
        ProfileActions(
            onBack = { events += "back" },
            onSaveName = { events += "name $it" },
            onColourChosen = { events += "colour $it" },
            onRemovePhoto = { events += "remove photo" },
            onConfirmEmail = { events += "send link" },
            onOpenOnWeb = { events += "web" },
            onLanguageChosen = { events += "language $it" },
            onTimeZoneChosen = { events += "zone $it" },
            onSaveBirthday = { events += "birthday $it" },
            onSignOut = { events += "sign out" },
            onConfirmSignOut = { events += "confirm sign out" },
            onDeleteAccount = { events += "delete" },
        )

    private fun row(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.showProfile(shown: ProfileUiState = uiState) {
        uiState = shown
        setContent {
            NhaTheme {
                systemBack.Provide {
                    ProfileContent(uiState, actions, rememberSnackbarHostState(), clock = ProfileContentStates.clock)
                }
            }
        }
        waitForIdle()
    }

    /** Taps [row], then waits for what the panel it opens shows. */
    private fun ComposeUiTest.open(
        row: SemanticsMatcher,
        shows: SemanticsMatcher,
    ) {
        onNode(row).performScrollTo().performClick()
        waitFor(shows)
    }

    private fun ComposeUiTest.openOptions() {
        onNode(hasContentDescription("More options")).performClick()
        waitFor(row("Open on the web"))
    }

    private fun ComposeUiTest.waitUntilGone(matcher: SemanticsMatcher) =
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isEmpty() }

    @Test
    fun theRowsSayWhatTheProfileIsSetTo() =
        runComposeUiTest {
            showProfile()

            onNode(hasText("Parent · admin")).assertExists()
            listOf(
                "Name" to "Anna Nowak",
                "Username" to "anna",
                "Birthday" to "3 May",
                "Email" to "anna@nowak.family",
                "Language" to "English",
                "Time zone" to "Warsaw",
            ).forEach { (title, value) -> onNode(hasText(title) and hasText(value)).assertExists() }

            uiState = ProfileContentStates.loaded(ProfileContentStates.ola)
            waitForIdle()
            onNode(row("Birthday") and hasText("Not set")).assertExists()
            onNode(row("Language") and hasText("The family's language")).assertExists()
            onNode(row("Time zone") and hasText("The family's (Warsaw)")).assertExists()
        }

    private val saveName = row("Save the name")

    @Test
    fun aNameTypedIsSavedAndBackAsksBeforeItIsLost() =
        runComposeUiTest {
            showProfile()
            open(row("Name"), saveName)
            val input = hasSetTextAction() and hasContentDescription("Name")

            onNode(input).performTextReplacement(" ")
            waitForIdle()
            onNode(saveName).assertIsNotEnabled()
            onNode(input).performTextReplacement("Anna Kowalska")
            waitForIdle()
            onNode(saveName).performClick()
            assertEquals(listOf("name Anna Kowalska"), events)

            onNode(hasContentDescription("Close")).performClick()
            waitFor(row("Discard the changes"))
            onNode(row("Discard the changes")).performClick()
            waitUntilGone(saveName)
        }

    @Test
    fun aColourPickedIsSavedAtOnceAndThePhotoCanGoOnlyWhenThereIsOne() =
        runComposeUiTest {
            // The photo loads through Coil, whose default loader would keep a later test from setting the app's own.
            SingletonImageLoader.setUnsafe { context -> ImageLoader(context) }
            showProfile()
            open(row("Photo and colour"), row("Choose a photo"))
            onNode(hasText("Teal") and hasRole(Role.RadioButton)).assertIsSelected()
            onNode(row("Remove photo")).assertDoesNotExist()

            onNode(hasText("Green") and hasRole(Role.RadioButton)).performClick()
            uiState =
                uiState.copy(progress = ProfileProgress(pendingPhoto = PendingPhoto(byteArrayOf(1), replacing = null, uploading = true)))
            waitForIdle()
            onNode(row("Remove photo")).performClick()
            waitFor(hasText("Remove your photo?"))
            assertEquals(listOf("colour green"), events)
            onNode(row("Remove photo")).performClick()

            assertEquals(listOf("colour green", "remove photo"), events)
        }

    @Test
    fun aColourCodeTypedBecomesTheColourAndReturnsToThePhoto() =
        runComposeUiTest {
            showProfile()
            open(row("Photo and colour"), row("Custom colour"))
            val use = row("Use this colour")
            open(row("Custom colour"), use)
            val code = hasSetTextAction() and hasContentDescription("Colour code")

            onNode(code).performTextReplacement("#3A7B")
            waitFor(hasText("Use #rrggbb, such as #3a7bd5."))
            onNode(use).assertIsNotEnabled()
            onNode(code).performTextReplacement("#3A7BD5")
            waitForIdle()
            onNode(use).assertIsEnabled().performClick()

            waitFor(row("Choose a photo"))
            assertEquals(listOf("colour #3a7bd5"), events)
        }

    @Test
    fun theBirthdayIsSetOnItsWheelsAndRemoved() =
        runComposeUiTest {
            showProfile()
            open(row("Birthday"), row("Save the birthday"))
            val month = onNode(hasContentDescription("Month")).fetchSemanticsNode().config

            runOnUiThread { month.getOrNull(SemanticsActions.SetProgress)?.action?.invoke(1f) }
            waitForIdle()
            onNode(row("Save the birthday")).performClick()
            onNode(row("Remove the birthday")).performClick()

            assertEquals(listOf("birthday ${Birthday(day = 3, month = 2)}", "birthday null"), events)
        }

    @Test
    fun aLanguagePickedIsSavedAndCloses() =
        runComposeUiTest {
            showProfile()
            open(row("Language"), row("Polski"))
            onNode(row("English") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).assertIsSelected()

            onNode(row("The family's language")).performClick()

            waitUntilGone(row("Polski"))
            assertEquals(listOf("language null"), events)
        }

    @Test
    fun aTimeZoneIsFoundByItsCityOrFollowsTheFamilys() =
        runComposeUiTest {
            showProfile()
            val familys = row("The family's") and hasText("Warsaw · 09:41")
            open(row("Time zone"), familys)
            onNode(hasSetTextAction()).performTextInput("new york")
            waitFor(row("New York"))
            onNode(row("New York")).performClick()
            waitUntilGone(row("New York"))

            open(row("Time zone"), familys)
            onNode(familys).performClick()

            assertEquals(listOf("zone America/New_York", "zone null"), events)
        }

    @Test
    fun anEmailWithNothingToConfirmOpensTheWeb() =
        runComposeUiTest {
            showProfile()

            onNode(row("Email") and hasText("On the web")).performScrollTo().performClick()

            assertEquals(listOf("web"), events)
        }

    @Test
    fun anAddressWaitingIsConfirmedFromItsPanel() =
        runComposeUiTest {
            showProfile(ProfileContentStates.loaded(ProfileContentStates.annaPending))
            open(row("Email") and hasText("Not confirmed: anna.nowak@example.com"), row("Send the link"))
            onNode(hasText("anna@nowak.family")).assertExists()
            onNode(hasText("Waiting to be confirmed. Nothing is sent to it until then.")).assertExists()

            onNode(row("Send the link")).performClick()
            uiState = uiState.copy(progress = ProfileProgress(sendingConfirmation = true))
            waitForIdle()
            onNode(row("Send the link")).assertIsNotEnabled()
            uiState = ProfileContentStates.loaded(ProfileContentStates.annaLinkSent)
            waitUntilGone(row("Send again"))

            // The link works until 21:10 in Warsaw, Anna's zone.
            open(row("Email"), row("Send again"))
            onNode(hasText("We sent a link to it. It works until 16 December, 21:10.")).assertExists()
            onNode(row("Change it on the web")).performClick()
            waitForIdle()
            assertEquals(listOf("send link", "web"), events)
        }

    @Test
    fun withoutAMailServerAnAddressWaitsForAnAdmin() =
        runComposeUiTest {
            showProfile(ProfileContentStates.loaded(ProfileContentStates.annaPending.copy(emailConfirmationAvailable = false)))
            open(row("Email"), row("Send the link"))

            onNode(row("Send the link")).assertIsNotEnabled()
            onNode(hasText("An admin must set up email in Settings › Email before an address can be confirmed.")).assertExists()
        }

    @Test
    fun signingOutAsksAndSaysWhatWouldBeLost() =
        runComposeUiTest {
            showProfile()
            clickOnUiThread(row("Sign out"))
            uiState = uiState.copy(signOut = SignOutQuestion(unsentChanges = 0))
            waitFor(hasText("Sign out on this phone?"))
            uiState = uiState.copy(signOut = SignOutQuestion(unsentChanges = 3))
            waitFor(hasText("Sign out and lose 3 changes?"))

            onNode(row("Sign out anyway")).performClick()

            assertEquals(listOf("sign out", "confirm sign out"), events)
        }

    @Test
    fun aParentDeletesTheirAccountOnlyOnceAsked() =
        runComposeUiTest {
            showProfile()
            openOptions()
            onNode(row("Delete my account")).performClick()
            waitFor(hasText("Delete your account?"))
            assertEquals(emptyList(), events)

            onNode(row("Delete my account")).performClick()

            assertEquals(listOf("delete"), events)
        }

    @Test
    fun aChildHasNoAccountToDelete() =
        runComposeUiTest {
            showProfile(ProfileContentStates.loaded(ProfileContentStates.ola))
            openOptions()

            onNode(row("Delete my account")).assertDoesNotExist()
        }

    @Test
    fun aProfileThatCouldNotLoadStillSignsOut() =
        runComposeUiTest {
            showProfile(ProfileUiState(profile = LoadState.Error(IllegalStateException())))
            onNode(row("Try again")).assertExists()
            openOptions()

            onNode(row("Sign out")).performClick()
            waitForIdle()

            assertEquals(listOf("sign out"), events)
        }

    @Test
    fun backClosesThePanelBeforeTheScreen() =
        runComposeUiTest {
            showProfile()
            open(row("Photo and colour"), row("Custom colour"))
            open(row("Custom colour"), row("Use this colour"))

            runOnUiThread { systemBack.press() }
            waitFor(row("Choose a photo"))
            runOnUiThread { systemBack.press() }
            waitUntilGone(row("Choose a photo"))
            assertEquals(emptyList(), events)

            onNode(hasContentDescription("Back")).performClick()
            assertEquals(listOf("back"), events)
        }
}
