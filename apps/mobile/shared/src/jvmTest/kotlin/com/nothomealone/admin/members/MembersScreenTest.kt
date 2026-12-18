package com.nothomealone.admin.members

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.NativeClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.addMemberChoices
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Members (14.1–14.3, 14.9–14.11, 14.15) on its content with fixed states, as the ViewModel drives it. */
@OptIn(ExperimentalTestApi::class)
class MembersScreenTest {
    private val events = mutableListOf<String>()
    private val sharer = JvmTextSharer()
    private val clipboard = RecordingClipboard()
    private val back = SystemBack()
    private var uiState: MembersUiState by mutableStateOf(MembersStates.state())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(state: MembersUiState) {
        uiState = state
        setContent {
            back.Provide {
                CompositionLocalProvider(LocalClipboard provides clipboard) {
                    NhaTheme {
                        MembersContent(
                            uiState = uiState,
                            actions =
                                MembersActions(
                                    onTabChosen = { uiState = uiState.copy(tab = it) },
                                    onOpenMember = { events += "open ${it.id}" },
                                    onAddMember = { way ->
                                        events += "add $way"
                                        val choices = uiState.addChoices
                                        uiState =
                                            uiState.copy(
                                                addForm =
                                                    MembersStates.addForm(
                                                        choices,
                                                        way ?: if (choices.invite) AddWay.Invite else AddWay.Create,
                                                    ),
                                            )
                                    },
                                    onSendAgain = { events += "send ${it.id}" },
                                    onRevoke = { uiState = uiState.copy(confirmingRevoke = it) },
                                    onRevokeConfirmed = {
                                        events += "revoke ${uiState.confirmingRevoke?.id}"
                                        uiState = uiState.copy(confirmingRevoke = null)
                                    },
                                    onRevokeDismissed = {
                                        events += "cancel"
                                        uiState = uiState.copy(confirmingRevoke = null)
                                    },
                                    onIssuedDone = {
                                        events += "done"
                                        uiState = uiState.copy(issued = null)
                                    },
                                    addMember =
                                        AddMemberActions(
                                            onChange = { change -> uiState.addForm?.let { uiState = uiState.copy(addForm = change(it)) } },
                                            onSubmit = { events += "submit" },
                                            onDismissed = { uiState = uiState.copy(addForm = null) },
                                        ),
                                ),
                            snackbar = rememberSnackbarHostState(),
                            textSharer = sharer,
                            timeZone = MembersStates.timeZone,
                        )
                    }
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun eachMemberShowsTheirNameUsernameAndBadges() =
        runComposeUiTest {
            show(MembersStates.state())

            fun inRow(
                id: String,
                text: String,
            ) = onNode(hasText(text) and hasAnyAncestor(hasTestTag("member-$id")), useUnmergedTree = true).assertExists()

            inRow("anna", "Anna")
            inRow("anna", "You")
            inRow("anna", "@anna")
            inRow("anna", "Parent")
            inRow("anna", "Admin")
            inRow("jan", "Child")
            inRow("ewa", "Set-up pending")
            inRow("kuba", "Disabled")
            assertTrue(onAllNodes(hasText("You"), useUnmergedTree = true).fetchSemanticsNodes().size == 1)

            onNode(hasTestTag("member-jan")).performClick()
            assertEquals(listOf("open jan"), events)
        }

    @Test
    fun anAdminSeesTheChipsWithTheOpenCountAndTheFab() =
        runComposeUiTest {
            show(MembersStates.state())

            onNode(hasTestTag("members-tabs")).assertExists()
            onNode(hasText("2") and hasAnyAncestor(hasTestTag("members-tab-invitations")), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("members-fab")).performClick()
            waitFor(hasText("Add a member"))
            assertEquals(listOf("add null"), events)
        }

    @Test
    fun aParentSeesNoChipsButMayAddAChild() =
        runComposeUiTest {
            show(MembersStates.state(viewer = MembersStates.tomekViewer))

            onNode(hasTestTag("members-tabs")).assertDoesNotExist()
            onNode(hasText("Invitations")).assertDoesNotExist()

            onNode(hasTestTag("members-fab")).performClick()
            waitFor(hasText("Add a member"))

            onNode(hasText("Invite with a link")).assertDoesNotExist()
            onNode(hasTestTag("create-child-only")).assertExists()
            onNode(hasText("As a Parent, you add a Child. They set a password with a set-up link.")).assertExists()
            onNode(hasTestTag("create-role")).assertDoesNotExist()
            onNode(button("Add member") and hasAnyAncestor(hasTestTag("add-member"))).assertExists()
        }

    @Test
    fun theAddSheetSwapsTheFieldsForTheWayChosen() =
        runComposeUiTest {
            show(MembersStates.state().copy(addForm = MembersStates.addForm(addMemberChoices(MembersStates.annaViewer))))
            waitFor(hasText("Add a member"))

            onNode(hasText("Link works for")).assertExists()
            onNode(button("Create invitation")).assertExists()

            onNode(hasText("Create the account")).performClick()
            waitForIdle()

            onNode(hasText("Link works for")).assertDoesNotExist()
            onNode(hasText("Display name")).assertExists()
            onNode(hasTestTag("create-role")).assertExists()
            assertEquals(AddWay.Create, uiState.addForm?.way)

            onNode(hasTestTag("add-member-submit")).performClick()
            assertEquals(listOf("submit"), events)
        }

    @Test
    fun aTakenUsernameShowsUnderItsField() =
        runComposeUiTest {
            val form =
                MembersStates
                    .addForm(addMemberChoices(MembersStates.tomekViewer))
                    .copy(displayName = "Jan", username = "jan", usernameTaken = true)
            show(MembersStates.state(viewer = MembersStates.tomekViewer).copy(addForm = form))
            waitFor(hasText("Add a member"))

            onNode(hasText("That username is taken. Choose another."), useUnmergedTree = true).assertExists()
        }

    @Test
    fun invitationsShowSendAgainOnlyWithAnEmail() =
        runComposeUiTest {
            show(MembersStates.state(tab = MembersTab.Invitations))

            onNode(hasText("Joins as a Parent")).assertExists()
            onNode(hasText("Expires on 25 Dec · made by Anna on 18 Dec")).assertExists()
            onNode(hasText("ewa.kowalska@gmail.com · emailed on 18 Dec")).assertExists()
            onNode(hasText("Joins as a Child")).assertExists()
            onNode(hasTestTag("invitation-send-again") and hasAnyAncestor(hasTestTag("invitation-inv-ewa"))).assertExists()
            onNode(hasTestTag("invitation-send-again") and hasAnyAncestor(hasTestTag("invitation-inv-link"))).assertDoesNotExist()

            onNode(hasTestTag("invitation-send-again")).performClick()
            assertEquals(listOf("send inv-ewa"), events)
        }

    @Test
    fun revokeAsksWithTheWebsDialog() =
        runComposeUiTest {
            show(MembersStates.state(tab = MembersTab.Invitations))

            onNode(hasTestTag("invitation-revoke") and hasAnyAncestor(hasTestTag("invitation-inv-link"))).performClick()
            waitFor(hasText("Revoke this invitation?"))
            onNode(hasText("Its link stops working at once. Whoever has it can't join with it.")).assertExists()
            onNode(button("Cancel")).performClick()
            waitForIdle()
            assertEquals(listOf("cancel"), events)

            onNode(hasTestTag("invitation-revoke") and hasAnyAncestor(hasTestTag("invitation-inv-link"))).performClick()
            waitFor(hasText("Revoke this invitation?"))
            onNode(button("Revoke invitation")).performClick()
            waitForIdle()
            assertEquals(listOf("cancel", "revoke inv-link"), events)
        }

    @Test
    fun noOpenInvitationsOffersInvitingWithoutTheFab() =
        runComposeUiTest {
            show(MembersStates.state(invitations = MembersStates.content(emptyList()), tab = MembersTab.Invitations))

            onNode(hasText("No open invitations")).assertExists()
            onNode(hasTestTag("members-fab")).assertDoesNotExist()
            onNode(button("Invite with a link")).performClick()
            waitFor(hasText("Add a member"))
            assertEquals(listOf("add Invite"), events)
        }

    @Test
    fun onlyYouOffersAddingWithoutTheFab() =
        runComposeUiTest {
            show(MembersStates.state(members = MembersStates.content(listOf(MembersStates.anna))))

            onNode(hasText("Only you so far")).assertExists()
            onNode(hasTestTag("members-fab")).assertDoesNotExist()
        }

    @Test
    fun aLoadErrorHasNoChipsNorFab() =
        runComposeUiTest {
            show(MembersStates.state(members = LoadState.Error(java.io.IOException("offline"))))

            onNode(hasText("Couldn't load the members.")).assertExists()
            onNode(button("Try again")).assertExists()
            onNode(hasTestTag("members-tabs")).assertDoesNotExist()
            onNode(hasTestTag("members-fab")).assertDoesNotExist()
        }

    @Test
    fun theLinkSheetCopiesSharesAndOnlyDoneClosesIt() =
        runComposeUiTest {
            show(MembersStates.state().copy(issued = IssuedLinkShown.Invitation(MembersStates.issuedToEwa)))
            waitFor(hasText("Invitation link"))

            onNode(hasText("Hand this link to whoever joins as a Parent. It works once and expires on 25 December 2026.")).assertExists()
            onNode(hasText("Sent to ewa.kowalska@gmail.com."), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("issued-link-copy")).performClick()
            waitFor(button("Copied"))
            onNode(hasTestTag("issued-link-share")).performClick()
            waitForIdle()
            assertEquals(listOf(MembersStates.link.url), clipboard.copied)
            assertEquals(listOf(MembersStates.link.url), sharer.shared)

            runOnUiThread { back.press() }
            waitForIdle()
            onNode(hasText("Invitation link")).assertExists()
            assertTrue("done" !in events)

            onNode(hasTestTag("issued-link-done")).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Invitation link")).fetchSemanticsNodes().isEmpty() }
            assertEquals(listOf("done"), events)
        }

    @Test
    fun aSetUpLinkNamesTheMemberWithoutAnEmailNotice() =
        runComposeUiTest {
            show(MembersStates.state().copy(issued = IssuedLinkShown.SetupLink("Jan", MembersStates.link)))
            waitFor(hasText("Set-up link for Jan"))

            onNode(hasText("Hand this link to Jan in person. It works once and expires on 25 December 2026.")).assertExists()
            onNode(hasTestTag("issued-link-email")).assertDoesNotExist()
        }

    /** The clipboard, which keeps each text copied. */
    @OptIn(ExperimentalComposeUiApi::class)
    private class RecordingClipboard : Clipboard {
        val copied = mutableListOf<String>()

        override suspend fun getClipEntry(): ClipEntry? = null

        override suspend fun setClipEntry(clipEntry: ClipEntry?) {
            val selection = clipEntry?.nativeClipEntry as StringSelection
            copied += selection.getTransferData(DataFlavor.stringFlavor) as String
        }

        @Suppress("OVERRIDE_DEPRECATION")
        override val nativeClipboard: NativeClipboard get() = error("The tests have no system clipboard")
    }
}
