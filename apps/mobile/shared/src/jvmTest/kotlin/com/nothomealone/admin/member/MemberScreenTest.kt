package com.nothomealone.admin.member

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** A member's page (14.4–14.6, 14.12, 14.13) on its content with fixed states, as the ViewModel drives it. */
@OptIn(ExperimentalTestApi::class)
class MemberScreenTest {
    private val events = mutableListOf<String>()
    private val back = SystemBack()
    private var uiState: MemberUiState by mutableStateOf(MemberStates.state())

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private val tabTags = listOf("member-tab-profile", "member-tab-permissions", "member-tab-signin", "member-tab-access")

    private fun ComposeUiTest.show(state: MemberUiState) {
        uiState = state
        setContent {
            back.Provide {
                NhaTheme {
                    MemberContent(
                        uiState = uiState,
                        actions =
                            MemberActions(
                                onBack = { events += "back" },
                                onTabChosen = { uiState = uiState.copy(chosenTab = it) },
                                onOpenAccount = { events += "open account" },
                                onDiscard = {
                                    events += "discard"
                                    uiState = uiState.copy(profileForm = null, permissionDraft = emptyMap())
                                },
                                onPermissionReset = { events += "reset $it" },
                                onSavePermissions = { events += "save permissions" },
                                onConfirmed = {
                                    events += "confirmed ${uiState.confirming}"
                                    uiState = uiState.copy(confirming = null)
                                },
                                onConfirmationDismissed = { uiState = uiState.copy(confirming = null) },
                            ),
                        snackbar = rememberSnackbarHostState(),
                        textSharer = JvmTextSharer(),
                        timeZone = MembersStates.timeZone,
                        today = MemberStates.today,
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.chooseTab(tab: MemberTab) {
        onNode(hasTestTag("member-tab-${tab.name.lowercase()}")).performClick()
        waitForIdle()
    }

    @Test
    fun anAdminOnAParentHasEveryTabAndEveryAccessAction() =
        runComposeUiTest {
            show(MemberStates.state())

            onNode(hasTestTag("member-header")).assertExists()
            tabTags.forEach { onNode(hasTestTag(it)).assertExists() }
            onNode(hasTestTag("member-profile")).assertExists()

            chooseTab(MemberTab.Access)
            onNode(hasTestTag("member-access")).assertExists()
            onNode(hasTestTag("member-admin-action")).assertExists()
            onNode(button("Make admin")).assertExists()
            onNode(hasTestTag("member-disable-action")).assertExists()
            onNode(hasTestTag("member-remove-action")).assertExists()
        }

    @Test
    fun anAdminOnTheirOwnRowHasOnlyAccessWithStopBeingAdmin() =
        runComposeUiTest {
            show(MemberStates.state(member = MembersStates.anna))

            onNode(hasTestTag("member-tabs")).assertExists()
            onNode(hasTestTag("member-tab-access")).assertExists()
            tabTags.dropLast(1).forEach { onNode(hasTestTag(it)).assertDoesNotExist() }
            onNode(hasTestTag("member-access")).assertExists()
            onNode(hasText("Your admin rights")).assertExists()
            onNode(button("Stop being admin")).assertExists()
            onNode(hasTestTag("member-disable-action")).assertDoesNotExist()
            onNode(hasTestTag("member-remove-action")).assertDoesNotExist()
        }

    @Test
    fun aParentOnAChildHasEveryTabButNoAdminRights() =
        runComposeUiTest {
            show(MemberStates.state(viewer = MembersStates.tomekViewer, member = MembersStates.jan))

            tabTags.forEach { onNode(hasTestTag(it)).assertExists() }
            chooseTab(MemberTab.Access)
            onNode(hasTestTag("member-admin-action")).assertDoesNotExist()
            onNode(hasTestTag("member-disable-action")).assertExists()
            onNode(hasTestTag("member-remove-action")).assertExists()
        }

    @Test
    fun aParentOnAnotherParentIsToldThereIsNothingToChange() =
        runComposeUiTest {
            show(MemberStates.state(viewer = MembersStates.tomekViewer, member = MembersStates.ewa))

            onNode(hasTestTag("member-header")).assertExists()
            onNode(hasTestTag("member-tabs")).assertDoesNotExist()
            onNode(hasTestTag("member-pointer")).assertExists()
            onNode(hasText("There's nothing you can change for this member.")).assertExists()
            onNode(hasTestTag("member-open-account")).assertDoesNotExist()
        }

    @Test
    fun aChildOnTheirOwnRowIsPointedToTheirAccount() =
        runComposeUiTest {
            show(MemberStates.state(viewer = MemberStates.janViewer, member = MembersStates.jan))

            onNode(hasTestTag("member-tabs")).assertDoesNotExist()
            onNode(hasText("Your own profile, password and sessions are on your account pages.")).assertExists()
            onNode(hasTestTag("member-open-account")).performClick()
            assertEquals(listOf("open account"), events)
        }

    @Test
    fun aParentOnTheirOwnRowIsPointedToTheirAccount() =
        runComposeUiTest {
            show(MemberStates.state(viewer = MembersStates.tomekViewer, member = MembersStates.tomek))

            onNode(hasTestTag("member-tabs")).assertDoesNotExist()
            onNode(hasTestTag("member-open-account")).assertExists()
        }

    @Test
    fun aMemberNotInTheFamilyShowsNotAvailable() =
        runComposeUiTest {
            show(MemberStates.notFound())

            onNode(hasText("Members")).assertExists()
            onNode(hasText("Not available")).assertExists()
            onNode(hasText("This isn't available to you. Ask a parent or an admin if you need it.")).assertExists()
            onNode(hasTestTag("member-header")).assertDoesNotExist()
            onNode(button("Go back")).performClick()
            assertEquals(listOf("back"), events)
        }

    @Test
    fun backWithNothingUnsavedLeavesAtOnce() =
        runComposeUiTest {
            show(MemberStates.state())

            onNode(hasContentDescription("Back")).performClick()
            waitForIdle()
            onNode(hasTestTag("member-discard")).assertDoesNotExist()
            assertEquals(listOf("back"), events)
        }

    @Test
    fun backWithAnUnsavedProfileAsksBeforeDiscarding() =
        runComposeUiTest {
            val form = MemberProfileForm.of(MembersStates.tomekWithBirthday).copy(displayName = "Tomasz")
            show(MemberStates.state().copy(profileForm = form))

            onNode(hasContentDescription("Back")).performClick()
            waitFor(hasTestTag("member-discard"))
            onNode(hasText("Discard your changes?")).assertExists()
            assertEquals(emptyList(), events)

            onNode(button("Keep editing")).performClick()
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag("member-discard")).fetchSemanticsNodes().isEmpty() }
            assertEquals(emptyList(), events)

            onNode(hasContentDescription("Back")).performClick()
            waitFor(hasTestTag("member-discard"))
            onNode(button("Discard") and hasAnyAncestor(hasTestTag("member-discard"))).performClick()
            waitForIdle()
            assertEquals(listOf("discard", "back"), events)
        }

    @Test
    fun systemBackWithAnUnsavedPermissionAsksToo() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Permissions).copy(permissionDraft = mapOf("chat" to ModulePermission.View)))

            runOnUiThread { back.press() }
            waitFor(hasTestTag("member-discard"))
            assertEquals(emptyList(), events)
        }

    @Test
    fun removeAsksWithWhatIsDeletedAndWhatStays() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Access).copy(confirming = MemberConfirmation.Remove))
            waitFor(hasTestTag("member-confirm"))

            onNode(hasText("Remove Tomek from the family?")).assertExists()
            onNode(
                hasText(
                    "Tomek's private items and files, photo, permissions and sign-in methods are deleted, and they're signed " +
                        "out everywhere at once. Shared items, chat messages and history stay under their display name, marked " +
                        "removed. This can't be undone.",
                ),
            ).assertExists()

            onNode(button("Remove member") and hasAnyAncestor(hasTestTag("member-confirm"))).performClick()
            waitForIdle()
            assertEquals(listOf("confirmed Remove"), events)
        }

    @Test
    fun anUnsavedPermissionShowsTheBarWhichSaves() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Permissions).copy(permissionDraft = mapOf("chat" to ModulePermission.View)))

            onNode(hasTestTag("member-permissions")).assertExists()
            onNode(hasTestTag("permissions-unsaved")).assertExists()
            onNode(hasText("1 change not saved"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("permission-chat-differs"), useUnmergedTree = true).assertExists()

            onNode(hasTestTag("permissions-save")).performClick()
            assertEquals(listOf("save permissions"), events)
        }

    @Test
    fun aPickForAModuleNoLongerListedHasNoBar() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Permissions).copy(permissionDraft = mapOf("switched-off" to ModulePermission.View)))

            onNode(hasTestTag("member-permissions")).assertExists()
            onNode(hasTestTag("permissions-unsaved")).assertDoesNotExist()
        }

    @Test
    fun theOneTimePasswordOnceShownClosesOnlyWithDone() =
        runComposeUiTest {
            show(MemberStates.state().copy(oneTimePassword = OneTimePasswordForm(password = "correct horse battery", set = true)))
            waitFor(hasTestTag("one-time-password-shown"))

            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasTestTag("one-time-password-shown")).assertExists()
            onNode(hasTestTag("one-time-password-done")).assertExists()
        }

    @Test
    fun noUnsavedPermissionHasNoBar() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Permissions))

            onNode(hasTestTag("member-permissions")).assertExists()
            onNode(hasTestTag("permissions-unsaved")).assertDoesNotExist()
        }

    @Test
    fun aPermissionThatDiffersFromTheDefaultResets() =
        runComposeUiTest {
            show(MemberStates.state(tab = MemberTab.Permissions))

            onNode(hasTestTag("permission-calendar-differs"), useUnmergedTree = true).assertExists()
            onNode(hasText("Differs from default"), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("permission-shopping-list-differs"), useUnmergedTree = true).assertDoesNotExist()
            onNode(hasTestTag("permission-shopping-list-reset")).assertDoesNotExist()

            onNode(hasTestTag("permission-calendar-reset")).performClick()
            assertEquals(listOf("reset calendar"), events)
        }
}
