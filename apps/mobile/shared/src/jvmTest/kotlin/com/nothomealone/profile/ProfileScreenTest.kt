package com.nothomealone.profile

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.clickOnUiThread
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * The profile's own behaviour, on [ProfileContent] with a state that follows edits as the ViewModel's does:
 * typing or picking a colour makes the draft.
 */
@OptIn(ExperimentalTestApi::class)
class ProfileScreenTest {
    private val systemBack = SystemBack()
    private val events = mutableListOf<String>()

    private val saveChanges = hasText("Save changes") and hasRole(Role.Button)
    private val nameInput = hasSetTextAction() and hasContentDescription("Display name")

    private fun ComposeUiTest.showProfile(
        profile: Profile,
        progress: ProfileProgress = ProfileProgress(),
    ) {
        setContent {
            NhaTheme {
                systemBack.Provide {
                    var uiState by remember { mutableStateOf(ProfileContentStates.loaded(profile, progress)) }
                    ProfileContent(
                        uiState = uiState,
                        snackbar = rememberSnackbarHostState(),
                        actions =
                            ProfileActions(
                                onBack = { events += "back" },
                                onDiscard = {
                                    events += "discard"
                                    uiState = uiState.copy(draft = null)
                                },
                                onDisplayNameChange = { uiState = uiState.copy(draft = NameAndColour(it, uiState.colour)) },
                                onColourChange = { uiState = uiState.copy(draft = NameAndColour(uiState.displayName, it)) },
                            ),
                    )
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun saveChangesIsEnabledOnceTheNameChanged() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)
            onNode(saveChanges).assertIsNotEnabled()

            onNode(nameInput).performTextReplacement("Anna Kowalska")
            waitForIdle()

            onNode(saveChanges).assertIsEnabled()
        }

    @Test
    fun manageChildrenIsNotOnTheProfile() =
        runComposeUiTest {
            // A Parent manages their Children in Settings › Members, not from the profile.
            showProfile(ProfileContentStates.anna)
            onNode(hasText("Manage children")).assertDoesNotExist()
            onNode(hasText("Delete account")).assertExists()
        }

    @Test
    fun removePhotoShowsOnlyWithAPhoto() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)
            onNode(hasContentDescription("Change photo") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Choose from gallery"))
            onNode(hasText("Take a photo")).assertExists()
            onNode(hasText("Remove photo")).assertDoesNotExist()
        }

    @Test
    fun removePhotoShowsWithAPhoto() =
        runComposeUiTest {
            // A photo on its way up counts as the photo, and it has no address for the test to download.
            showProfile(ProfileContentStates.ola, ProfileProgress(pendingPhoto = PendingPhoto(byteArrayOf(1), null, uploading = true)))
            onNode(hasContentDescription("Change photo") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Choose from gallery"))
            onNode(hasText("Remove photo")).assertExists()
        }

    @Test
    fun backWithUnsavedChangesAsksToDiscardThem() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)
            onNode(nameInput).performTextReplacement("Anna Kowalska")
            waitForIdle()

            runOnUiThread { systemBack.press() }
            waitFor(hasText("Discard your changes?"))
            assertEquals(emptyList(), events)

            onNode(hasText("Discard") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("discard", "back"), events)
            onNode(saveChanges).assertIsNotEnabled()
        }

    @Test
    fun theBackArrowWithUnsavedChangesAsksAndKeepEditingStays() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)
            onNode(hasContentDescription("Green") and hasRole(Role.RadioButton)).performClick()
            waitForIdle()

            onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()
            waitFor(hasText("Discard your changes?"))
            onNode(hasText("Keep editing") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(emptyList(), events)
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
            onNode(saveChanges).assertIsEnabled()
        }

    private val customColour = hasContentDescription("Custom colour") and hasRole(Role.RadioButton)
    private val colourCode = hasSetTextAction() and hasContentDescription("Colour code")
    private val useThisColour = hasText("Use this colour") and hasRole(Role.Button)

    @Test
    fun aColourCodeTypedInThePickerBecomesTheColourInLowercase() =
        runComposeUiTest {
            val chosen = mutableListOf<String>()
            setContent {
                NhaTheme {
                    ColourField(colour = "blue", onColourChange = { chosen += it })
                }
            }
            waitForIdle()
            onNode(customColour).assertIsNotSelected().performClick()
            waitFor(hasText("Pick your colour"))

            onNode(colourCode).performTextReplacement("#3A7B")
            waitFor(hasText("Use #rrggbb, such as #3a7bd5."))
            onNode(useThisColour).assertIsNotEnabled()

            onNode(colourCode).performTextReplacement("#3A7BD5")
            waitForIdle()
            onNode(hasText("Use #rrggbb, such as #3a7bd5.")).assertDoesNotExist()
            onNode(useThisColour).assertIsEnabled().performClick()
            waitForIdle()

            assertEquals(listOf("#3a7bd5"), chosen)
        }

    @Test
    fun aPickedColourIsTheChosenCustomSwatch() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)
            onNode(customColour).assertIsNotSelected().performClick()
            waitFor(useThisColour)

            onNode(colourCode).performTextReplacement("#e0457b")
            waitForIdle()
            onNode(useThisColour).performClick()
            waitForIdle()

            onNode(customColour).assertIsSelected()
            onNode(hasContentDescription("Teal") and hasRole(Role.RadioButton)).assertIsNotSelected()
            onNode(saveChanges).assertIsEnabled()
        }

    @Test
    fun backWithoutChangesGoesBack() =
        runComposeUiTest {
            showProfile(ProfileContentStates.anna)

            onNode(hasContentDescription("Back") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("back"), events)
            onNode(hasText("Discard your changes?")).assertDoesNotExist()
        }

    private val emailRow = hasText("Email address") and hasRole(Role.Button)
    private val confirm = hasText("Confirm") and hasRole(Role.Button)
    private val sendAgain = hasText("Send again") and hasRole(Role.Button)
    private val onWeb = hasText("Change it, or use a linked account's email, on the web") and hasRole(Role.Button)

    /** The profile with [profile]'s email, its dialog opened from the email row. */
    private fun ComposeUiTest.showEmailDialog(
        profile: Profile,
        progress: ProfileProgress = ProfileProgress(),
    ) {
        setContent {
            NhaTheme {
                ProfileContent(
                    uiState = ProfileContentStates.loaded(profile, progress),
                    snackbar = rememberSnackbarHostState(),
                    actions =
                        ProfileActions(
                            onConfirmEmail = { events += "confirm" },
                            onOpenEmailOnWeb = { events += "web" },
                        ),
                )
            }
        }
        waitForIdle()
        clickOnUiThread(emailRow)
        waitFor(onWeb)
    }

    @Test
    fun theEmailRowShowsTheAddressWaitingAsNotConfirmed() =
        runComposeUiTest {
            showProfile(ProfileContentStates.annaPending)

            onNode(
                emailRow and hasText("anna@nowak.family") and hasText("anna.nowak@example.com") and hasText("Not confirmed"),
            ).assertExists()
        }

    @Test
    fun aConfirmedEmailOnlyHandsOffToTheWeb() =
        runComposeUiTest {
            showEmailDialog(ProfileContentStates.anna)

            onNode(hasText("anna@nowak.family") and hasRole(Role.Button).not()).assertExists()
            onNode(confirm).assertDoesNotExist()
            onNode(sendAgain).assertDoesNotExist()
        }

    @Test
    fun anAddressWaitingCanBeConfirmed() =
        runComposeUiTest {
            showEmailDialog(ProfileContentStates.annaPending)
            onNode(hasText("Waiting to be confirmed. Nothing is sent to it until then.")).assertExists()

            onNode(confirm).assertIsEnabled().performClick()
            waitForIdle()

            assertEquals(listOf("confirm"), events)
        }

    @Test
    fun anAddressWithALinkSentSendsAgain() =
        runComposeUiTest {
            // The link works until 21:10 in Warsaw, Anna's zone.
            showEmailDialog(ProfileContentStates.annaLinkSent)

            onNode(sendAgain).assertIsEnabled()
            onNode(confirm).assertDoesNotExist()
            onNode(hasText("We sent a link to it. It works until 16 December, 21:10.")).assertExists()
        }

    @Test
    fun withoutAMailServerConfirmWaitsForAnAdmin() =
        runComposeUiTest {
            showEmailDialog(ProfileContentStates.annaPending.copy(emailConfirmationAvailable = false))

            onNode(confirm).assertIsNotEnabled()
            onNode(hasText("An admin must set up email in Settings › Email before an address can be confirmed.")).assertExists()
        }

    @Test
    fun confirmWaitsWhileTheLinkIsOnItsWay() =
        runComposeUiTest {
            showEmailDialog(ProfileContentStates.annaPending, ProfileProgress(sendingConfirmation = true))

            onNode(confirm).assertIsNotEnabled()
        }

    @Test
    fun changingTheEmailOpensTheWeb() =
        runComposeUiTest {
            showEmailDialog(ProfileContentStates.annaPending)

            onNode(onWeb).performClick()
            waitForIdle()

            assertEquals(listOf("web"), events)
            onNode(onWeb).assertDoesNotExist()
        }
}
