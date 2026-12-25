package com.nothomealone.admin.members

import app.cash.turbine.test
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.data.AdminProblemTypes
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.NewInvitation
import com.nothomealone.admin.data.NewMember
import com.nothomealone.admin.member.MemberRemovals
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.io.IOException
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
class MembersViewModelTest {
    private val removals = MemberRemovals()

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

    /** The ViewModel with its state collected, as the screen does. */
    private fun TestScope.model(
        repository: FakeAdminRepository,
        viewer: SignedInMember = MembersStates.annaViewer,
    ): MembersViewModel {
        val model = MembersViewModel(repository, session(viewer), flowOf("en"), removals, OfflineState(JvmNetworkMonitor()))
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun anAdminSeesTheMembersWithoutRemovedOnesAndTheInvitations() =
        runTest {
            val repository = FakeAdminRepository(members = MembersStates.family + MembersStates.gone)
            val model = model(repository)

            val state = model.uiState.value
            assertTrue(state.mayOpenFamily)
            assertEquals("The Nowaks", state.familyName)
            assertEquals(MembersStates.invitations, state.openInvitations)
            assertEquals(MembersStates.family, state.family)
            assertEquals("en", state.familyLanguage)
        }

    @Test
    fun aParentSeesNoInvitationsAndAddsAChildOnly() =
        runTest {
            val model = model(FakeAdminRepository(), MembersStates.tomekViewer)

            val state = model.uiState.value
            assertFalse(state.mayOpenFamily)
            assertNull(state.invitations)

            model.onAddMember()
            val form = assertNotNull(model.uiState.value.addForm)
            assertEquals(AddWay.Create, form.way)
            assertTrue(form.childOnly)
        }

    @Test
    fun aNameTypedInTheDockStartsAnAccountWhoseUsernameFollowsItUntilTyped() =
        runTest {
            val model = model(FakeAdminRepository())

            model.onAddNamed("Łucja Nowak")
            val form = assertNotNull(model.uiState.value.addForm)
            assertEquals(AddWay.Create, form.way)
            assertEquals("lucja.nowak", form.username)

            model.onAddFormChanged { it.withUsername("lucy") }
            model.onAddFormChanged { it.withDisplayName("Łucja") }
            assertEquals(
                "lucy",
                model.uiState.value.addForm
                    ?.username,
            )
        }

    @Test
    fun invitationsThatCouldntBeLoadedAgainAreSaidInTheStatusLine() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)
            assertEquals(model.uiState.value.members, model.uiState.value.loaded)

            val stale = LoadState.Content(MembersStates.invitations, MembersStates.loadedAt, staleError = IOException("offline"))
            repository.invitationsState.value = stale
            assertEquals(stale, model.uiState.value.loaded)
        }

    @Test
    fun aMemberRemovedOnTheirPageIsSaidByTheMembersShownNotOneLeftOpenElsewhere() =
        runTest {
            model(FakeAdminRepository())
            val model = model(FakeAdminRepository())

            removals.removed("Jan")

            assertEquals(MembersNotice.Removed("Jan"), model.notices.first())
        }

    @Test
    fun refreshLoadsTheMembersAndAnAdminsInvitations() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.refresh()

            assertEquals(listOf("refresh members", "refresh invitations"), repository.calls)
        }

    @Test
    fun anInvitationMadeShowsItsLinkOnce() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onAddMember()
            model.onAddFormChanged {
                it.copy(inviteRole = MemberRole.Parent, lifetimeInDays = 30, email = " Ewa.Kowalska@gmail.com ", language = "pl")
            }
            model.onAddSubmitted()

            assertEquals(
                listOf("invite ${NewInvitation(MemberRole.Parent, 30, "ewa.kowalska@gmail.com", "pl")}"),
                repository.calls,
            )
            val state = model.uiState.value
            assertNull(state.addForm)
            assertEquals(IssuedLinkShown.Invitation(MembersStates.issuedToEwa), state.issued)

            model.onIssuedClosed(sayCopied = true)
            assertNull(model.uiState.value.issued)
            assertEquals(MembersNotice.LinkCopied, model.notices.first())
        }

    @Test
    fun aWrongEmailStaysInTheFormWithoutAsking() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onAddMember()
            model.onAddFormChanged { it.copy(email = "not an address") }
            model.onAddSubmitted()

            assertTrue(repository.calls.isEmpty())
            assertTrue(assertNotNull(model.uiState.value.addForm).emailError)
        }

    @Test
    fun anAccountCreatedShowsItsSetUpLink() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onAddMember()
            model.onAddFormChanged { it.copy(way = AddWay.Create, displayName = " Jan ", username = "jan", createRole = MemberRole.Child) }
            model.onAddSubmitted()

            assertEquals(listOf("add ${NewMember("Jan", "jan", MemberRole.Child)}"), repository.calls)
            assertEquals(IssuedLinkShown.SetupLink("Jan", MembersStates.link), model.uiState.value.issued)
            assertNull(model.uiState.value.addForm)
        }

    @Test
    fun aTakenUsernameStaysUnderItsFieldUntilItChanges() =
        runTest {
            val repository = FakeAdminRepository()
            repository.failure = MembersStates.problem(AdminProblemTypes.USERNAME_TAKEN)
            val model = model(repository, MembersStates.tomekViewer)

            model.onAddMember()
            model.onAddFormChanged { it.copy(displayName = "Jan", username = "jan") }
            model.onAddSubmitted()

            val form = assertNotNull(model.uiState.value.addForm)
            assertEquals(UsernameError.Taken(suggestion = "jan2"), form.usernameError)
            assertFalse(form.submitting)
            assertNull(model.uiState.value.issued)

            model.onAddFormChanged { it.copy(username = "janek") }
            assertNull(assertNotNull(model.uiState.value.addForm).usernameError)
        }

    @Test
    fun aWriteNotConfirmedLeavesTheFormAsItWas() =
        runTest {
            val repository = FakeAdminRepository()
            repository.outcome = RecentSignInResult.Cancelled
            val model = model(repository)

            model.onAddMember()
            model.onAddSubmitted()

            val form = assertNotNull(model.uiState.value.addForm)
            assertFalse(form.submitting)
            assertNull(form.error)
            assertNull(model.uiState.value.issued)

            repository.outcome = RecentSignInResult.HandedOff
            model.onAddSubmitted()
            assertNotNull(model.uiState.value.addForm)
            assertNull(model.uiState.value.issued)
        }

    @Test
    fun revokeAsksFirstThenSaysItIsDone() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onRevoke(MembersStates.toEwa)
                assertEquals(MembersStates.toEwa, model.uiState.value.confirmingRevoke)
                assertTrue(repository.calls.isEmpty())

                model.onRevokeConfirmed()
                assertNull(model.uiState.value.confirmingRevoke)
                assertEquals(listOf("revoke inv-ewa"), repository.calls)
                assertEquals(MembersNotice.Revoked, awaitItem())
            }
        }

    @Test
    fun revokeDismissedChangesNothing() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.onRevoke(MembersStates.toEwa)
            model.onRevokeDismissed()

            assertNull(model.uiState.value.confirmingRevoke)
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun revokeNotConfirmedSaysNothing() =
        runTest {
            val repository = FakeAdminRepository()
            repository.outcome = RecentSignInResult.Cancelled
            val model = model(repository)

            model.notices.test {
                model.onRevoke(MembersStates.linkOnly)
                model.onRevokeConfirmed()

                assertEquals(listOf("revoke inv-link"), repository.calls)
                expectNoEvents()
            }
        }

    @Test
    fun anInvitationGoneMeanwhileLeavesTheList() =
        runTest {
            val repository = FakeAdminRepository()
            repository.failure = MembersStates.problem(AdminProblemTypes.NOT_FOUND)
            val model = model(repository)

            model.notices.test {
                model.onRevoke(MembersStates.linkOnly)
                model.onRevokeConfirmed()

                assertEquals(MembersNotice.InvitationGone, awaitItem())
                assertEquals(listOf("revoke inv-link", "refresh invitations"), repository.calls)
            }
        }

    @Test
    fun sendAgainSaysWhereItWent() =
        runTest {
            val repository = FakeAdminRepository()
            val model = model(repository)

            model.notices.test {
                model.onSendAgain(MembersStates.toEwa)

                assertEquals(MembersNotice.Sent("ewa.kowalska@gmail.com"), awaitItem())
                assertEquals(listOf("send inv-ewa"), repository.calls)
                assertNull(model.uiState.value.issued)
            }
        }

    @Test
    fun sendAgainWhoseEmailFailedShowsTheNewLink() =
        runTest {
            val repository = FakeAdminRepository()
            repository.issued = MembersStates.issuedToEwa.copy(email = InvitationEmail.NotSet)
            val model = model(repository)

            model.onSendAgain(MembersStates.toEwa)

            val issued = assertIs<IssuedLinkShown.Invitation>(model.uiState.value.issued)
            assertTrue(issued.resent)
        }
}
