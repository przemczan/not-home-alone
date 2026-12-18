package com.nothomealone.admin.member

import app.cash.turbine.test
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.AdminProblemTypes
import com.nothomealone.admin.data.MemberProfileChange
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.members.FakeAdminRepository
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.members.MemberState
import com.nothomealone.profile.FakePhotoProcessor
import com.nothomealone.shell.confirm.RecentSignInResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class MemberViewModelTest {
    private val removals = MemberRemovals()
    private var sessionRefreshes = 0

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun session(viewer: SignedInMember) =
        MutableStateFlow<SessionState>(
            SessionState.SignedIn(
                server = checkNotNull(ServerAddress.fromSaved("home.example")),
                member = viewer,
                family = Family(name = "The Nowaks"),
            ),
        )

    /** [memberId]'s page as [viewer] sees it, with its state collected, as the screen does. */
    private fun TestScope.model(
        repository: FakeAdminRepository,
        memberId: String = "tomek",
        viewer: SignedInMember = MembersStates.annaViewer,
    ): MemberViewModel {
        val model =
            MemberViewModel(
                memberId = memberId,
                repository = repository,
                session = session(viewer),
                refreshSession = { sessionRefreshes++ },
                photoProcessor = FakePhotoProcessor(),
                removals = removals,
            )
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    /** The Permissions row of [moduleKey] as the page shows it. */
    private fun MemberViewModel.row(moduleKey: String): PermissionRow = uiState.value.permissionRows.first { it.moduleKey == moduleKey }

    // Tabs

    @Test
    fun anAdminOnAnotherParentHasEveryTab() =
        runTest {
            val state = model(FakeAdminRepository()).uiState.value

            assertEquals(listOf(MemberTab.Profile, MemberTab.Permissions, MemberTab.SignIn, MemberTab.Access), state.tabs)
            assertEquals(MemberTab.Profile, state.shownTab)
            assertTrue(state.manages)
            assertTrue(state.marksAdmin)
            assertNull(state.pointer)
            assertEquals(MembersStates.tomek, state.loadedMember)
            assertEquals("https://home.example", state.serverOrigin)
        }

    @Test
    fun anAdminOnTheirOwnRowHasAccessOnly() =
        runTest {
            val state = model(FakeAdminRepository(), memberId = "anna").uiState.value

            assertTrue(state.isSelf)
            assertEquals(listOf(MemberTab.Access), state.tabs)
            assertFalse(state.manages)
            assertTrue(state.marksAdmin)
        }

    @Test
    fun aParentOnAChildManagesButDoesNotMarkAdmin() =
        runTest {
            val state = model(FakeAdminRepository(), memberId = "jan", viewer = MembersStates.tomekViewer).uiState.value

            assertEquals(listOf(MemberTab.Profile, MemberTab.Permissions, MemberTab.SignIn, MemberTab.Access), state.tabs)
            assertTrue(state.manages)
            assertFalse(state.marksAdmin)
        }

    @Test
    fun aParentOnAnotherParentHasNothingToChange() =
        runTest {
            val state = model(FakeAdminRepository(), memberId = "anna", viewer = MembersStates.tomekViewer).uiState.value

            assertTrue(state.tabs.isEmpty())
            assertEquals(MemberPointer.NothingToChange, state.pointer)
        }

    @Test
    fun aChildOnTheirOwnRowIsPointedToTheirAccount() =
        runTest {
            val state = model(FakeAdminRepository(), memberId = "jan", viewer = MemberStates.janViewer).uiState.value

            assertTrue(state.tabs.isEmpty())
            assertEquals(MemberPointer.OwnAccount, state.pointer)
        }

    @Test
    fun aMissingOrRemovedMemberIsNotFound() =
        runTest {
            val repository = FakeAdminRepository(members = MembersStates.family + MembersStates.gone)

            assertTrue(model(repository, memberId = "nobody").uiState.value.notFound)
            val removed = model(repository, memberId = "gone").uiState.value
            assertTrue(removed.notFound)
            assertTrue(removed.tabs.isEmpty())
            assertNull(removed.pointer)
        }

    // Profile

    @Test
    fun aChangedDisplayNameIsUnsavedAndMayBeSaved() =
        runTest {
            val model = model(FakeAdminRepository())
            assertFalse(model.uiState.value.hasUnsavedProfile)

            model.onDisplayNameChange("Tomasz")

            assertTrue(model.uiState.value.hasUnsavedProfile)
            assertTrue(model.uiState.value.canSaveProfile)
            assertTrue(model.uiState.value.hasUnsavedChanges)
        }

    @Test
    fun saveChangesSendsOnlyTheChangedFields() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onDisplayNameChange(" Tomasz ")
                model.onSaveProfile()

                assertEquals(listOf("profile tomek ${MemberProfileChange(displayName = "Tomasz")}"), repository.calls)
                assertEquals(MemberNotice.ProfileSaved, awaitItem())
            }
            val state = model.uiState.value
            assertNull(state.profileForm)
            assertFalse(state.hasUnsavedProfile)
            assertEquals("Tomasz", state.loadedMember?.displayName)
        }

    @Test
    fun aTakenUsernameKeepsTheFormAndSaysSoUntilItChanges() =
        runTest {
            val repository = FakeAdminRepository()
            repository.failure = MembersStates.problem(AdminProblemTypes.USERNAME_TAKEN)
            val model = model(repository)

            model.notices.test {
                model.onUsernameChange("anna")
                model.onSaveProfile()

                val form = assertNotNull(model.uiState.value.profileForm)
                assertTrue(form.usernameTaken)
                assertFalse(form.saving)
                assertEquals("anna", form.username)
                assertFalse(model.uiState.value.canSaveProfile)
                expectNoEvents()
            }

            model.onUsernameChange("tomasz")
            assertFalse(assertNotNull(model.uiState.value.profileForm).usernameTaken)
        }

    @Test
    fun discardDropsTheProfileAndPermissionChanges() =
        runTest {
            val model = model(FakeAdminRepository())

            model.onDisplayNameChange("Tomasz")
            model.onPermissionPicked("chat", ModulePermission.None)
            assertTrue(model.uiState.value.hasUnsavedChanges)

            model.onDiscard()

            val state = model.uiState.value
            assertNull(state.profileForm)
            assertTrue(state.permissionDraft.isEmpty())
            assertFalse(state.hasUnsavedChanges)
        }

    // Permissions

    @Test
    fun aPickedPermissionIsUnsavedUntilTheSavedOneIsPickedAgain() =
        runTest {
            val model = model(FakeAdminRepository())

            model.onPermissionPicked("calendar", ModulePermission.Edit)

            assertEquals(1, model.uiState.value.unsavedPermissions)
            val row = model.row("calendar")
            assertEquals(ModulePermission.Edit, row.permission)
            assertTrue(row.unsaved)

            model.onPermissionPicked("calendar", ModulePermission.View)

            assertEquals(0, model.uiState.value.unsavedPermissions)
            assertFalse(model.row("calendar").unsaved)
        }

    @Test
    fun resetToDefaultPicksTheRolesDefault() =
        runTest {
            val model = model(FakeAdminRepository())

            model.onPermissionReset("calendar")

            assertEquals(mapOf("calendar" to ModulePermission.Edit), model.uiState.value.permissionDraft)
            assertFalse(model.row("calendar").differs)
        }

    @Test
    fun savePermissionsSavesEveryChangeAtOnce() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onPermissionPicked("calendar", ModulePermission.Edit)
                model.onPermissionPicked("chat", ModulePermission.None)
                model.onSavePermissions()

                val changes = mapOf("calendar" to ModulePermission.Edit, "chat" to ModulePermission.None)
                assertEquals(listOf("permissions tomek $changes"), repository.calls)
                assertEquals(MemberNotice.PermissionsSaved, awaitItem())
            }
            val state = model.uiState.value
            assertTrue(state.permissionDraft.isEmpty())
            assertFalse(state.savingPermissions)
            assertEquals(ModulePermission.None, model.row("chat").permission)
        }

    @Test
    fun permissionsNotConfirmedKeepTheDraft() =
        runTest {
            val repository = FakeAdminRepository()
            repository.outcome = RecentSignInResult.Cancelled
            val model = model(repository)

            model.notices.test {
                model.onPermissionPicked("chat", ModulePermission.View)
                model.onSavePermissions()

                assertEquals(1, repository.calls.size)
                expectNoEvents()
            }
            assertEquals(mapOf("chat" to ModulePermission.View), model.uiState.value.permissionDraft)
            assertFalse(model.uiState.value.savingPermissions)
        }

    @Test
    fun picksTheReloadedPermissionsNoLongerNeedDoNotCountNorSave() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)
            model.onPermissionPicked("calendar", ModulePermission.Edit)
            model.onPermissionPicked("chat", ModulePermission.None)
            model.onPermissionPicked("notes", ModulePermission.View)

            // Meanwhile Calendar was given Edit on the web, and Chat was switched off.
            repository.permissionsStates.getValue("tomek").value =
                MembersStates.content(
                    MembersStates.permissions
                        .filter { it.moduleKey != "chat" }
                        .map { if (it.moduleKey == "calendar") it.copy(permission = ModulePermission.Edit, overridden = false) else it },
                )

            val state = model.uiState.value
            assertEquals(mapOf("notes" to ModulePermission.View), state.permissionChanges)
            assertEquals(1, state.unsavedPermissions)
            assertFalse(model.row("calendar").unsaved)
            assertEquals(ModulePermission.Edit, model.row("calendar").permission)

            model.onSavePermissions()

            assertEquals(listOf("permissions tomek ${mapOf("notes" to ModulePermission.View)}"), repository.calls)
            assertTrue(
                model.uiState.value.permissionDraft
                    .isEmpty(),
            )
            assertFalse(model.uiState.value.hasUnsavedChanges)
        }

    @Test
    fun picksThatAllStoppedCountingLeaveNothingUnsaved() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)
            model.onPermissionPicked("chat", ModulePermission.None)

            // Chat was switched off meanwhile.
            repository.permissionsStates.getValue("tomek").value =
                MembersStates.content(MembersStates.permissions.filter { it.moduleKey != "chat" })

            assertFalse(model.uiState.value.hasUnsavedChanges)
            model.onSavePermissions()
            assertTrue(repository.calls.isEmpty())
        }

    // Sign-in

    @Test
    fun aSetUpLinkShowsOnce() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onCreateSetupLink()

            assertEquals(listOf("setup link tomek"), repository.calls)
            assertEquals(IssuedLinkShown.SetupLink("Tomek", MembersStates.link), model.uiState.value.issued)
            assertEquals(emptySet(), model.uiState.value.working)

            model.onIssuedDone()
            assertNull(model.uiState.value.issued)
        }

    @Test
    fun aTooShortOneTimePasswordIsCheckedWithoutAsking() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onOneTimePassword()
            model.onOneTimePasswordChange("short")
            model.onOneTimePasswordSubmitted()

            val form = assertNotNull(model.uiState.value.oneTimePassword)
            assertTrue(form.checked)
            assertFalse(form.set)
            assertTrue(form.shownRejections.isNotEmpty())
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aOneTimePasswordSetShowsItOnceAndIsForgottenWhenTheSheetCloses() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onOneTimePassword()
            model.onOneTimePasswordChange("correct horse battery")
            model.onOneTimePasswordSubmitted()

            assertEquals(listOf("one-time password tomek correct horse battery"), repository.calls)
            val form = assertNotNull(model.uiState.value.oneTimePassword)
            assertTrue(form.set)
            assertFalse(form.submitting)

            model.onOneTimePasswordDismissed()
            assertNull(model.uiState.value.oneTimePassword)
        }

    @Test
    fun unlinkAsksFirstThenSaysItIsDone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onUnlink(MembersStates.googleLink)
                assertEquals(MemberConfirmation.Unlink(MembersStates.googleLink), model.uiState.value.confirming)
                assertTrue(repository.calls.isEmpty())

                model.onConfirmed()

                assertNull(model.uiState.value.confirming)
                assertEquals(listOf("unlink tomek link-google"), repository.calls)
                assertEquals(MemberNotice.Unlinked("Tomek", "Google"), awaitItem())
            }
        }

    @Test
    fun unlinkingTheOnlySignInMethodIsRefused() =
        runTest {
            val repository = FakeAdminRepository()
            repository.failure = MembersStates.problem(AdminProblemTypes.LAST_SIGN_IN_METHOD)
            val model = model(repository)

            model.notices.test {
                model.onUnlink(MembersStates.googleLink)
                model.onConfirmed()

                assertEquals(MemberNotice.Refused(MemberRefusal.OnlySignInMethod("Tomek")), awaitItem())
            }
            assertEquals(emptySet(), model.uiState.value.working)
        }

    @Test
    fun endAllSessionsAsksFirstThenSaysHowMany() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onEndSessions()
                assertEquals(MemberConfirmation.EndSessions, model.uiState.value.confirming)

                model.onConfirmed()

                assertEquals(listOf("end sessions tomek"), repository.calls)
                assertEquals(MemberNotice.SessionsEnded(2), awaitItem())
            }
        }

    // Access

    @Test
    fun makeAdminCanBeUndone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onToggleAdmin()

                val made = awaitItem()
                assertEquals(MemberNotice.AdminChanged("Tomek", isAdmin = true, undoable = true), made)
                assertTrue(assertNotNull(model.uiState.value.loadedMember).isAdmin)

                model.onUndo(made)

                assertEquals(MemberNotice.AdminChanged("Tomek", isAdmin = false, undoable = false), awaitItem())
                assertFalse(assertNotNull(model.uiState.value.loadedMember).isAdmin)
            }
            assertEquals(listOf("admin tomek true", "admin tomek false"), repository.calls)
        }

    @Test
    fun disableCanBeUndone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onToggleDisabled()

                val disabled = awaitItem()
                assertEquals(MemberNotice.DisabledChanged("Tomek", disabled = true, undoable = true), disabled)
                assertEquals(MembersStates.tomek.copy(state = MemberState.Disabled), model.uiState.value.loadedMember)

                model.onUndo(disabled)

                assertEquals(MemberNotice.DisabledChanged("Tomek", disabled = false, undoable = false), awaitItem())
                assertEquals(MembersStates.tomek.copy(state = MemberState.Active), model.uiState.value.loadedMember)
            }
            assertEquals(listOf("disabled tomek true", "disabled tomek false"), repository.calls)
        }

    @Test
    fun removeAsksFirstThenLeavesAndTellsMembers() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            removals.removed.test {
                model.onRemove()
                assertEquals(MemberConfirmation.Remove, model.uiState.value.confirming)
                assertTrue(repository.calls.isEmpty())

                model.onConfirmed()

                assertEquals(listOf("remove tomek"), repository.calls)
                assertEquals("Tomek", awaitItem())
            }
            model.left.first()
            assertTrue(model.uiState.value.notFound)
        }

    @Test
    fun anAdminStoppingBeingAdminAsksFirstThenReadsTheirSessionAgain() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository, memberId = "anna")

            model.notices.test {
                model.onToggleAdmin()
                assertEquals(MemberConfirmation.StopBeingAdmin, model.uiState.value.confirming)
                assertTrue(repository.calls.isEmpty())

                model.onConfirmed()

                assertEquals(listOf("admin anna false"), repository.calls)
                assertEquals(1, sessionRefreshes)
                assertEquals(MemberNotice.StoppedBeingAdmin, awaitItem())
            }
        }
}
