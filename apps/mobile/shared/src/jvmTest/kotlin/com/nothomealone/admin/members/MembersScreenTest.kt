package com.nothomealone.admin.members

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.RecordingClipboard
import com.nothomealone.settings.SettingsHost
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Members on its content with fixed states, as the ViewModel drives it, on 18 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class MembersScreenTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()
    private val back = SystemBack()
    private var uiState: MembersUiState by mutableStateOf(MembersStates.state())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.shows(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertExists() }

    private fun ComposeUiTest.showsNo(vararg texts: String) = texts.forEach { onNode(hasText(it)).assertDoesNotExist() }

    private fun ComposeUiTest.tap(matcher: SemanticsMatcher) {
        clickOnUiThread(matcher)
        waitForIdle()
    }

    private fun runTest(block: ComposeUiTest.() -> Unit) = runDesktopComposeUiTest(width = 360, height = 780, block = block)

    private fun ComposeUiTest.show(
        state: MembersUiState,
        clipboard: Clipboard = this@MembersScreenTest.clipboard,
    ) {
        uiState = state
        setContent {
            back.Provide {
                CompositionLocalProvider(LocalClipboard provides clipboard) {
                    SettingsHost {
                        MembersContent(uiState, actions, rememberSnackbarHostState(), MembersStates.clock)
                    }
                }
            }
        }
        waitForIdle()
    }

    private val actions =
        MembersActions(
            onRefresh = { events += "refresh" },
            onRefreshInvitations = { events += "refresh invitations" },
            onOpenMember = { events += "open ${it.id}" },
            onOpenProfile = { events += "profile" },
            onOpenFamily = { events += "family" },
            onAddMember = { events += "add" },
            onAddNamed = { events += "add $it" },
            onAddChanged = { change -> uiState = uiState.copy(addForm = uiState.addForm?.let(change)) },
            onAddSubmitted = { events += "submit" },
            onAddDismissed = { uiState = uiState.copy(addForm = null) },
            onSendAgain = { events += "send ${it.id}" },
            onRevoke = { uiState = uiState.copy(confirmingRevoke = it) },
            onRevokeConfirmed = {
                events += "take back ${uiState.confirmingRevoke?.id}"
                uiState = uiState.copy(confirmingRevoke = null)
            },
            onRevokeDismissed = { uiState = uiState.copy(confirmingRevoke = null) },
            onShareLink = { events += "share $it" },
            onIssuedClosed = { sayCopied ->
                events += "closed $sayCopied"
                uiState = uiState.copy(issued = null)
            },
        )

    @Test
    fun eachRowSaysWhoTheyAreAndOpensThemOrTheViewersProfile() =
        runTest {
            show(MembersStates.state(members = MembersStates.content(listOf(MembersStates.anna, MembersStates.ewa, MembersStates.kuba))))

            shows("3 members · 2 invitations", "Family", "Invited", "Parent · hasn't set up the account", "Child · disabled")
            onNode(button("ewa.kowalska@gmail.com") and hasText("As a Parent · until 25 December")).assertExists()
            onNode(button("Invitation link") and hasText("As a Child · until tomorrow at 11:00")).assertExists()

            tap(button("Kuba"))
            tap(button("Parent · admin · you"))
            assertEquals(listOf("open kuba", "profile"), events)
        }

    @Test
    fun manyMembersAreInvitedThenParentsThenChildrenEachCountedAndFolded() =
        runTest {
            show(MembersStates.state(members = MembersStates.content(MembersStates.many)))

            fun top(text: String) = onNode(hasText(text)).fetchSemanticsNode().positionInRoot.y
            showsNo("Family")
            assertTrue(top("Invited") < top("Parents"))
            onNode(hasText("Parents") and hasText("10")).assertExists()
            shows("5 more in Parents")
        }

    @Test
    fun aParentWhoIsntAnAdminSeesNoInvitationsAndAddsOnlyAChild() =
        runTest {
            val tomek = MembersStates.tomekViewer
            show(MembersStates.state(tomek))
            showsNo("Invited")
            tap(hasContentDescription("More options"))
            shows("Your profile")
            showsNo("Family and modules")

            uiState = uiState.copy(addForm = MembersStates.addForm(tomek))
            waitFor(hasText("Only an admin can add a Parent"))
            showsNo("Send a link", "Joins as a")
            tap(button("Add the child"))
            assertEquals(listOf("submit"), events)
        }

    @Test
    fun theDockFindsAMemberOrAddsOneByName() =
        runTest {
            show(MembersStates.state())

            onNode(hasSetTextAction()).performTextInput("ewa")
            waitFor(hasText("Add “ewa” as a member"))
            onAllNodes(button("Grandma Ewa")).onLast().assertExists()

            onNode(hasSetTextAction()).performTextReplacement("Zo")
            waitFor(hasText("Nobody in the family is called “Zo”."))
            tap(button("Add “Zo” as a member"))
            assertEquals(listOf("add Zo"), events)
        }

    @Test
    fun theFormSwapsItsFieldsForTheWayAndAsksBeforeWhatWasTypedGoes() =
        runTest {
            show(MembersStates.state().copy(addForm = MembersStates.addForm()))

            shows("The link works for", "Make the link")
            showsNo("Email language")
            onNode(hasContentDescription("Email") and hasSetTextAction()).performTextInput("ewa@poczta.example")
            waitForIdle()
            shows("Email language")

            tap(hasText("Make the account") and hasRole(Role.RadioButton))
            showsNo("The link works for")
            onNode(hasContentDescription("Name") and hasSetTextAction()).performTextInput("Łucja Nowak")
            waitForIdle()
            onNode(hasContentDescription("Username") and hasText("lucja.nowak")).assertExists()

            uiState = uiState.copy(addForm = uiState.addForm?.copy(usernameTaken = UsernameError.Taken("lucja.nowak2")))
            waitFor(hasText("Someone else has this username. Try lucja.nowak2."))

            tap(hasContentDescription("Close"))
            assertNotNull(uiState.addForm)
            tap(button("Discard the changes"))
            assertNull(uiState.addForm)
        }

    @Test
    fun anEmailedInvitationIsSentAgainOrTakenBackOnceAsked() =
        runTest {
            show(MembersStates.state())

            tap(button("ewa.kowalska@gmail.com"))
            shows("Invited as a Parent", "You invited them today", "Emailed today at 09:00", "Works until 25 December")
            tap(button("Send again"))
            assertEquals(listOf("send inv-ewa"), events)

            tap(button("ewa.kowalska@gmail.com"))
            tap(hasContentDescription("More options"))
            tap(button("Take the invitation back"))
            shows("Take the invitation back?")
            assertEquals(listOf("send inv-ewa"), events)
            tap(button("Take it back"))
            assertEquals(listOf("send inv-ewa", "take back inv-ewa"), events)
        }

    @Test
    fun anInvitationWithoutAnEmailIsOnlyTakenBack() =
        runTest {
            show(MembersStates.state())

            tap(button("Invitation link"))
            shows("Tomek invited them today", "Only a link, no email")
            showsNo("Send again")
            tap(button("Take the invitation back"))
            shows("Take the invitation back?")
        }

    @Test
    fun aNewLinkClosesOnlyOnceCopied() =
        runTest {
            show(MembersStates.state().copy(issued = IssuedLinkShown.Invitation(MembersStates.issuedToEwa)))

            shows("Give it to whoever joins as a Parent", "Emailed to ewa.kowalska@gmail.com", MembersStates.link.url)
            tap(button("Share it another way"))
            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(listOf("share ${MembersStates.link.url}"), events)

            tap(button("Copy and close"))
            assertEquals(listOf(MembersStates.link.url), clipboard.copied)
            assertEquals("closed true", events.last())
        }

    @Test
    fun aLinkThatCantBeCopiedMayBeClosedWithout() =
        runTest {
            val broken =
                object : Clipboard by clipboard {
                    override suspend fun setClipEntry(clipEntry: ClipEntry?) = error("The clipboard is full")
                }
            show(MembersStates.state().copy(issued = IssuedLinkShown.SetupLink("Zosia", MembersStates.setupLink)), broken)

            shows("A link for Zosia", "It works once, until tomorrow at 09:41")
            showsNo("Close without copying")
            tap(button("Copy and close"))
            shows("Copying didn't work. Select the link and copy it by hand.")
            assertTrue(events.isEmpty())
            tap(button("Close without copying"))
            assertEquals(listOf("closed false"), events)
        }

    @Test
    fun onlyTheViewerPointsAtThePlus() =
        runTest {
            show(
                MembersStates.state(
                    members = MembersStates.content(listOf(MembersStates.anna)),
                    invitations = MembersStates.content(emptyList()),
                ),
            )

            shows("Only you so far", "Add the rest of the family")
            tap(hasContentDescription("Add a member") and hasRole(Role.Button))
            assertEquals(listOf("add"), events)
        }

    @Test
    fun whatDidntLoadIsTriedAgain() =
        runTest {
            show(MembersStates.state(invitations = LoadState.Error(IOException("offline"))))
            tap(button("The invitations can't be loaded"))

            uiState = MembersStates.state(members = LoadState.Error(IOException("offline")))
            waitFor(hasText("The members can't be loaded"))
            tap(button("Try again"))
            assertEquals(listOf("refresh invitations", "refresh"), events)
        }
}
