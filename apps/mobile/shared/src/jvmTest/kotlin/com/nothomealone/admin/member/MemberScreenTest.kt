package com.nothomealone.admin.member

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.auth.SignedInMember
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.RecordingClipboard
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull

/** A member's page on its content with fixed states, as the ViewModel drives it, on 18 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class MemberScreenTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()
    private val back = SystemBack()
    private var uiState: MemberUiState by mutableStateOf(MemberStates.state())

    private val options = hasContentDescription("More options")

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.shows(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertExists(it) }

    private fun ComposeUiTest.showsNo(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    private fun ComposeUiTest.tap(matcher: SemanticsMatcher) {
        clickOnUiThread(matcher)
        waitForIdle()
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = 360, height = 1000, block = block)

    private fun actions(
        message: Boolean,
        map: Boolean,
    ) = MemberActions(
        onBack = { events += "back" },
        onGoToToday = { events += "today" },
        onRefresh = { events += "refresh" },
        onOpenMembers = { events += "members" },
        onOpenAccount = { events += "account" },
        onMessage = { events += "message" }.takeIf { message },
        onShowOnMap = { events += "map" }.takeIf { map },
        onEdit = { uiState = uiState.copy(profileForm = MemberProfileForm.of(assertNotNull(uiState.loadedMember))) },
        onProfileChanged = { change -> uiState = uiState.copy(profileForm = uiState.profileForm?.let(change)) },
        onSaveProfile = { events += "save ${uiState.profileForm?.birthday}" },
        onEditDismissed = { uiState = uiState.copy(profileForm = null) },
        onSavePermission = { key, permission -> events += "$key $permission" },
        onUsualPermissions = { events += "usual" },
        onIssuedClosed = { uiState = uiState.copy(issued = null) },
        onToggleDisabled = { events += "disabled" },
        onRemove = { uiState = uiState.copy(confirming = MemberConfirmation.Remove) },
        onConfirmed = { events += "confirmed ${uiState.confirming}" },
        onConfirmationDismissed = { uiState = uiState.copy(confirming = null) },
    )

    private fun ComposeUiTest.show(
        state: MemberUiState,
        message: Boolean = true,
        map: Boolean = true,
    ) {
        uiState = state
        setContent {
            back.Provide {
                CompositionLocalProvider(LocalClipboard provides clipboard) {
                    NhaTheme { MemberContent(uiState, actions(message, map), rememberSnackbarHostState(), clock = MembersStates.clock) }
                }
            }
        }
        waitForIdle()
    }

    private fun page(
        viewer: SignedInMember,
        member: AdminMember,
    ) = MemberStates.state(viewer = viewer, member = member)

    @Test
    fun anAdminSeesTheWholePageOfAnotherParentAndEveryOption() =
        runTest {
            show(MemberStates.state())

            shows("Parent · turns 43 on 12 March", "What Tomek may do", "Sign-in")
            onNode(button("Calendar") and hasText("View")).assertExists()
            tap(options)
            shows("Show on the map", "Change photo", "Usual permissions for a Parent", "Make an admin", "Disable the account")
            shows("Remove from the family")
            tap(button("Usual permissions for a Parent"))
            tap(hasContentDescription("Message Tomek"))
            assertEquals(listOf("usual", "message"), events)
        }

    @Test
    fun aParentHasNoAdminRightsToGiveOnAChildsPage() =
        runTest {
            show(page(MembersStates.tomekViewer, MemberStates.ola), message = false, map = false)

            shows("Child · turns 9 on 26 December", "What Ola may do")
            onNode(hasContentDescription("Message Ola")).assertDoesNotExist()
            tap(options)
            shows("Disable the account", "Remove from the family")
            showsNo("Make an admin", "Show on the map")
        }

    @Test
    fun aParentOnAnotherParentReadsTheProfileAndMayWriteToThem() =
        runTest {
            show(page(MembersStates.tomekViewer, MembersStates.ewa), map = false)

            shows("Parent · set-up pending", "There's nothing you can change for this member.", "Birthday")
            showsNo("Sign-in", "What Grandma Ewa may do", "Edit Grandma Ewa")
            onNode(options).assertDoesNotExist()
            tap(button("Message Grandma Ewa"))
            assertEquals(listOf("message"), events)
        }

    @Test
    fun anAdminOnTheirOwnPageOnlyGivesUpTheirRights() =
        runTest {
            show(page(MembersStates.annaViewer, MembersStates.anna))

            tap(button("Open your account"))
            tap(options)
            shows("Stop being an admin")
            showsNo("Show on the map", "Change photo", "Disable the account", "Remove from the family")
            assertEquals(listOf("account"), events)
        }

    @Test
    fun aMemberNotInTheFamilyShowsNotAvailable() =
        runTest {
            show(MemberStates.notFound())

            shows("This isn't open to you")
            tap(button("Go to Today"))
            assertEquals(listOf("today"), events)
        }

    @Test
    fun whatCouldntLoadIsTriedAgain() =
        runTest {
            show(MemberStates.state().copy(permissions = LoadState.Error(IOException("offline"))))
            tap(button("The permissions can't be loaded"))

            uiState = MemberUiState(viewer = MembersStates.annaViewer, member = LoadState.Error(IOException("offline")))
            waitFor(hasText("This member can't be loaded"))
            tap(button("Try again"))
            assertEquals(listOf("refresh", "refresh"), events)
        }

    @Test
    fun aDisabledAccountIsEnabledFromTheTop() =
        runTest {
            show(MemberStates.state(member = MemberStates.disabledJan))

            shows("Account disabled · can't sign in")
            tap(button("This account is disabled"))
            assertEquals(listOf("disabled"), events)
        }

    @Test
    fun aPermissionIsPickedThenSaved() =
        runTest {
            show(MemberStates.state())

            tap(button("Calendar"))
            shows("Edit is usual for a Parent.")
            tap(hasText("Not shown") and hasText("Doesn't see the module"))
            tap(button("Save the permission"))
            assertEquals(listOf("calendar None"), events)
        }

    @Test
    fun aBirthdayPickedOverTheFormGoesBackToItAndTheFormAsksBeforeItIsLost() =
        runTest {
            show(MemberStates.olasPage())

            tap(button("Edit Ola"))
            onNode(hasSetTextAction() and hasText("Ola")).performTextReplacement("Olga")
            waitForIdle()
            tap(button("Birthday"))
            tap(button("Remove the birthday"))
            shows("Olga")
            tap(button("Save Ola"))
            assertEquals(listOf("save null"), events)

            pressBack()
            shows("Discard your changes?")
            assertNotNull(uiState.profileForm)
        }

    @Test
    fun aNewLinkClosesOnlyWithItsButtonWhichCopiesIt() =
        runTest {
            show(MemberStates.state().copy(issued = IssuedLinkShown.SetupLink("Tomek", MembersStates.setupLink)))

            pressBack()
            shows("A link for Tomek")
            tap(button("Copy and close"))
            showsNo("A link for Tomek")
            assertEquals(listOf(MembersStates.setupLink.url), clipboard.copied)
        }

    @Test
    fun removingAsksWithWhatIsDeletedAndWhatStays() =
        runTest {
            show(MemberStates.state())

            tap(options)
            tap(button("Remove from the family"))
            shows(
                "Remove Tomek from the family?",
                "Tomek's private items, files and photo are deleted, and they're signed out everywhere. What they shared stays, with " +
                    "their name. You can't undo this.",
            )
            tap(button("Remove Tomek"))
            assertEquals(listOf("confirmed Remove"), events)
        }
}
