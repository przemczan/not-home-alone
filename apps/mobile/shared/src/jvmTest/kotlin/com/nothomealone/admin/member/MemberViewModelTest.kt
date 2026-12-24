package com.nothomealone.admin.member

import app.cash.turbine.test
import com.nothomealone.admin.IssuedLinkShown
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
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.CropState
import com.nothomealone.profile.FakePhotoProcessor
import com.nothomealone.profile.ProfileNotice
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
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
                offlineState = OfflineState(JvmNetworkMonitor()),
            )
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    /** What the member of the page may do in the module of [moduleKey]. */
    private fun MemberViewModel.permission(moduleKey: String): ModulePermission? = uiState.value.permissionOn(moduleKey)?.permission

    @Test
    fun aMissingOrRemovedMemberIsNotFound() =
        runTest {
            val repository = FakeAdminRepository(members = MembersStates.family + MembersStates.gone)

            assertTrue(model(repository, memberId = "nobody").uiState.value.notFound)
            val removed = model(repository, memberId = "gone").uiState.value
            assertTrue(removed.notFound)
            assertTrue(removed.sections.isEmpty())
            assertNull(removed.pointer)
        }

    @Test
    fun aViewerWhoMayNotChangeTheMemberNeverAsksForWhatTheServerRefuses() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository, memberId = "anna", viewer = MembersStates.tomekViewer)

            assertEquals(MemberPointer.NothingToChange, model.uiState.value.pointer)
            model.onEdit()
            assertNull(model.uiState.value.profileForm)

            model.refresh()
            assertEquals(listOf("refresh members"), repository.calls)
        }

    // Profile

    @Test
    fun savingSendsOnlyTheChangedFieldsAndClosesTheForm() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onEdit()
                model.onProfileChanged { it.copy(displayName = " Tomasz ") }
                model.onSaveProfile()

                assertEquals(listOf("profile tomek ${MemberProfileChange(displayName = "Tomasz")}"), repository.calls)
                assertEquals(MemberNotice.ProfileSaved("Tomasz"), awaitItem())
            }
            assertNull(model.uiState.value.profileForm)
            assertEquals(
                "Tomasz",
                model.uiState.value.loadedMember
                    ?.displayName,
            )
        }

    @Test
    fun savingWithNothingChangedOnlyClosesTheForm() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onEdit()
            model.onSaveProfile()

            assertNull(model.uiState.value.profileForm)
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aTakenUsernameKeepsTheFormAndSaysSoUntilItChanges() =
        runTest {
            val repository = FakeAdminRepository()
            repository.failure = MembersStates.problem(AdminProblemTypes.USERNAME_TAKEN)
            val model = model(repository)

            model.notices.test {
                model.onEdit()
                model.onProfileChanged { it.copy(username = "anna") }
                model.onSaveProfile()

                val form = assertNotNull(model.uiState.value.profileForm)
                assertTrue(form.usernameTaken)
                assertFalse(form.saving)
                assertFalse(form.valid)
                expectNoEvents()
            }

            model.onProfileChanged { it.copy(colour = "red") }
            assertTrue(assertNotNull(model.uiState.value.profileForm).usernameTaken)
            model.onProfileChanged { it.copy(username = "tomasz") }
            assertFalse(assertNotNull(model.uiState.value.profileForm).usernameTaken)
        }

    @Test
    fun aCroppedPhotoIsUploadedAsTheMembers() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onPhotoPicked(PickedPhoto("content://photo", isCapture = false))
                assertIs<CropState.Ready>(model.uiState.value.crop)

                model.onCropDone(CropRect(left = 0, top = 0, size = 100), quarterTurns = 0)

                assertEquals(MemberNotice.Photo(ProfileNotice.PhotoSaved), awaitItem())
            }
            assertEquals(listOf("photo tomek"), repository.calls)
            assertNull(model.uiState.value.crop)
            assertTrue(model.uiState.value.hasPhoto)
        }

    // Permissions

    @Test
    fun aPermissionIsSavedAtOnceAndCanBeUndone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onSavePermission("chat", ModulePermission.None)

                val saved = awaitItem()
                assertEquals(MemberNotice.PermissionSaved("Tomek", "chat", before = ModulePermission.Edit), saved)
                assertEquals(ModulePermission.None, model.permission("chat"))

                model.onUndo(saved)

                assertEquals(MemberNotice.PermissionsUndone, awaitItem())
                assertEquals(ModulePermission.Edit, model.permission("chat"))
            }
        }

    @Test
    fun theUsualPermissionsChangeOnlyThoseThatDifferAndUndoBringsThemBack() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onUsualPermissions()

                assertEquals(listOf("permissions tomek ${mapOf("calendar" to ModulePermission.Edit)}"), repository.calls)
                val back = awaitItem()
                assertTrue(
                    model.uiState.value.changesToUsual
                        .isEmpty(),
                )

                model.onUndo(back)

                assertEquals(MemberNotice.PermissionsUndone, awaitItem())
                assertEquals(ModulePermission.View, model.permission("calendar"))
            }
        }

    @Test
    fun aChangeNotConfirmedLeavesEverythingAsItWas() =
        runTest {
            val repository = FakeAdminRepository()
            repository.outcome = RecentSignInResult.Cancelled
            val model = model(repository)

            model.notices.test {
                model.onSavePermission("chat", ModulePermission.View)

                assertEquals(1, repository.calls.size)
                expectNoEvents()
            }
            assertEquals(ModulePermission.Edit, model.permission("chat"))
            assertTrue(
                model.uiState.value.working
                    .isEmpty(),
            )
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

            model.notices.test {
                model.onIssuedClosed(sayCopied = true)
                assertEquals(MemberNotice.LinkCopied, awaitItem())
            }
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
            assertTrue(form.shownRejections.isNotEmpty())
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aOneTimePasswordSetClosesTheFormAndIsForgotten() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onOneTimePassword()
                model.onOneTimePasswordChange("correct horse battery")
                model.onOneTimePasswordSubmitted()

                assertEquals(listOf("one-time password tomek correct horse battery"), repository.calls)
                assertEquals(MemberNotice.PasswordSet("Tomek"), awaitItem())
            }
            assertNull(model.uiState.value.oneTimePassword)
        }

    @Test
    fun aOneTimePasswordBeingSetKeepsItsFormToSayWhyItWasRefused() =
        runTest {
            val repository = FakeAdminRepository()
            val setting = CompletableDeferred<Unit>()
            repository.settingPassword = setting
            repository.failure = MembersStates.problem(AdminProblemTypes.USERNAME_TAKEN)
            val model = model(repository)
            model.onOneTimePassword()
            model.onOneTimePasswordChange("correct horse battery")
            model.onOneTimePasswordSubmitted()

            model.onOneTimePasswordDismissed()
            assertTrue(assertNotNull(model.uiState.value.oneTimePassword).submitting)

            setting.complete(Unit)
            runCurrent()
            assertFalse(assertNotNull(model.uiState.value.oneTimePassword).submitting)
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
                assertEquals(MemberNotice.Unlinked("Google"), awaitItem())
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
    fun signingOutEverywhereAsksFirstThenSaysItIsDone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onEndSessions()
                assertEquals(MemberConfirmation.EndSessions, model.uiState.value.confirming)

                model.onConfirmed()

                assertEquals(listOf("end sessions tomek"), repository.calls)
                assertEquals(MemberNotice.SessionsEnded("Tomek"), awaitItem())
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
            // The page stays as it was while it closes.
            assertEquals(false, model.uiState.value.notFound)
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
