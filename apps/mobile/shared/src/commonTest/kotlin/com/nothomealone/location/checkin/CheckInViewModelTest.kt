package com.nothomealone.location.checkin

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.CheckIn
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.phone.LocationAccuracy
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.ModeRequest
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flowOf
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
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration

@OptIn(ExperimentalCoroutinesApi::class)
class CheckInViewModelTest {
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
        }

    private val fix = LocationFix(latitude = 52.2297, longitude = 21.0122, accuracyM = 12.0, recordedAt = LocationStates.NOW)

    /** A phone that answers [answer] when asked for a fresh fix, waiting for [answering] first while it is set. */
    private class FakeSource(
        var answer: LocationFix?,
        var answering: CompletableDeferred<Unit>? = null,
    ) : LocationSource {
        val asked = mutableListOf<LocationAccuracy>()

        override val batches: Boolean = false

        override fun updates(request: ModeRequest): Flow<List<LocationFix>> = emptyFlow()

        override suspend fun freshFix(
            accuracy: LocationAccuracy,
            timeout: Duration,
        ): LocationFix? {
            asked += accuracy
            answering?.await()
            return answer
        }
    }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private class Sheet(
        val model: CheckInViewModel,
        val repository: FakeLocationRepository,
        val source: FakeSource,
        val notices: List<CheckInNotice>,
    ) {
        val state: CheckInUiState get() = model.uiState.value
    }

    /** The sheet, opened, for Anna with [location] and [chat] permissions, her settings [sharing]. */
    private fun TestScope.sheet(
        sharing: SharingSettings = LocationStates.annasSharing,
        location: ModulePermission? = ModulePermission.Edit,
        chat: ModulePermission? = ModulePermission.Edit,
        position: LocationFix? = fix,
        open: Boolean = true,
        mayTurnOn: Boolean = true,
    ): Sheet {
        val repository = FakeLocationRepository(sharing = sharing)
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        val source = FakeSource(position)
        val model = CheckInViewModel(repository, members, session, flowOf(location), flowOf(chat), flowOf(mayTurnOn), source, clock)
        val notices = mutableListOf<CheckInNotice>()
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        if (open) model.onOpen()
        return Sheet(model, repository, source, notices)
    }

    private val clock =
        object : Clock {
            override fun now() = LocationStates.NOW
        }

    private fun SharingSettings.switched(location: LocationSwitch?) =
        copy(location = location, stopped = location == LocationSwitch.Off || location == null)

    private fun problem(
        type: String,
        status: Int,
        reasons: List<String> = emptyList(),
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = status, reasons = reasons), Headers.Empty)

    @Test
    fun picksTheMembersOwnRecipientsAmongThoseWhoSeeTheMap() =
        runTest {
            val sheet = sheet()

            assertEquals(listOf("Ola", "Tomek", "Jan", "Ewa"), (sheet.state.recipients as LoadState.Content).data.map { it.displayName })
            assertEquals(listOf("m3", "m4"), sheet.state.picked)
            assertEquals(CheckInText.Arrived, sheet.state.text)
        }

    @Test
    fun leavesOutRecipientsWhoNoLongerSeeTheMap() =
        runTest {
            val sheet = sheet(sharing = LocationStates.annasSharing.copy(membersWithAccess = setOf("m2", "m3")))

            assertEquals(listOf("m3"), sheet.state.picked)
        }

    @Test
    fun checksInOnlyWithEditOnLocation() =
        runTest {
            assertEquals(true, sheet().state.canCheckIn)
            assertEquals(false, sheet(location = ModulePermission.View).state.canCheckIn)
            assertEquals(false, sheet(location = null).state.canCheckIn)
        }

    @Test
    fun offersPostingToChatOnlyWithEditOnIt() =
        runTest {
            assertTrue(sheet(chat = ModulePermission.Edit).state.mayPostToChat)
            assertFalse(sheet(chat = ModulePermission.View).state.mayPostToChat)
            assertFalse(sheet(chat = null).state.mayPostToChat)
        }

    @Test
    fun asksThePhoneForAFreshPositionOnEachOpening() =
        runTest {
            val sheet = sheet(open = false)
            val answering = CompletableDeferred<Unit>()
            sheet.source.answering = answering

            sheet.model.onOpen()
            assertEquals(CheckInPosition.Finding, sheet.state.position)
            assertFalse(sheet.state.canSend)

            answering.complete(Unit)
            assertEquals(CheckInPosition.Found(fix), sheet.state.position)
            assertTrue(sheet.state.canSend)
            assertEquals(listOf(LocationAccuracy.High), sheet.source.asked)
        }

    @Test
    fun saysWhenThePositionIsntKnown() =
        runTest {
            val sheet = sheet(position = null)

            assertEquals(CheckInPosition.NotFound, sheet.state.position)
            sheet.model.onSend()
            assertTrue(sheet.repository.checkIns.isEmpty())
        }

    @Test
    fun sendsTheTextToThosePickedWithThePosition() =
        runTest {
            val sheet = sheet()

            sheet.model.onText(CheckInText.Home)
            sheet.model.onRecipient("m4", picked = false)
            sheet.model.onRecipient("m2", picked = true)
            sheet.model.onPostToChat(true)
            sheet.model.onSend()

            assertEquals(listOf(CheckIn(CheckInText.Home, listOf("m3", "m2"), fix, postToChat = true)), sheet.repository.checkIns)
            assertEquals(listOf<CheckInNotice>(CheckInNotice.Sent), sheet.notices)
        }

    @Test
    fun whileOffItAsksAndSendsFromWhereThePhoneIsOnceLocationIsOn() =
        runTest {
            val sheet = sheet(sharing = LocationStates.annasSharing.switched(LocationSwitch.Off), position = null)
            sheet.model.onText(CheckInText.Home)

            sheet.model.onSend()
            // Today opens the check-in again as it comes back from the step that asked.
            sheet.model.onOpen()

            assertEquals(listOf<CheckInNotice>(CheckInNotice.AskToTurnOn(TurnOnFor.CheckIn(listOf("m3", "m4")))), sheet.notices)
            sheet.repository.sharingState.value =
                LoadState.Content(LocationStates.annasSharing.switched(LocationSwitch.On), LocationStates.LOADED_AT)
            sheet.source.answer = fix
            // On, but the phone's own prompt still shows over the step.
            assertTrue(sheet.repository.checkIns.isEmpty())

            assertTrue(sheet.model.onBackInView())

            assertEquals(listOf(CheckIn(CheckInText.Home, listOf("m3", "m4"), fix, postToChat = false)), sheet.repository.checkIns)
            assertEquals(CheckInNotice.Sent, sheet.notices.last())
        }

    @Test
    fun notNowSendsNothingThenOrLaterAndKeepsTheForm() =
        runTest {
            val sheet = sheet(sharing = LocationStates.annasSharing.switched(LocationSwitch.Off))
            sheet.model.onText(CheckInText.Home)
            sheet.model.onRecipient("m4", picked = false)
            sheet.model.onSend()

            sheet.model.onBackInView()
            sheet.repository.sharingState.value =
                LoadState.Content(LocationStates.annasSharing.switched(LocationSwitch.On), LocationStates.LOADED_AT)

            assertFalse(sheet.model.onBackInView())
            assertTrue(sheet.repository.checkIns.isEmpty())
            assertEquals(CheckInText.Home, sheet.state.text)
            assertEquals(listOf("m3"), sheet.state.picked)
            assertTrue(sheet.state.canSend)
        }

    @Test
    fun aServerOlderThanTheSwitchGetsItAtOnceAlsoWhileStopped() =
        runTest {
            val sheet = sheet(sharing = LocationStates.annasSharing.switched(null))

            sheet.model.onSend()

            assertEquals(1, sheet.repository.checkIns.size)
        }

    @Test
    fun aSharedDeviceSendsNothingWhileOff() =
        runTest {
            val sheet = sheet(sharing = LocationStates.annasSharing.switched(LocationSwitch.Off), mayTurnOn = false)

            sheet.model.onSend()

            assertFalse(sheet.state.canSend)
            assertTrue(sheet.notices.isEmpty())
            assertTrue(sheet.repository.checkIns.isEmpty())
        }

    @Test
    fun neverPostsToAChatTheMemberMayNotPostIn() =
        runTest {
            val sheet = sheet(chat = ModulePermission.View)

            sheet.model.onPostToChat(true)
            sheet.model.onSend()

            assertFalse(
                sheet.repository.checkIns
                    .single()
                    .postToChat,
            )
        }

    @Test
    fun asksToPickSomeoneBeforeSending() =
        runTest {
            val sheet = sheet()
            sheet.model.onRecipient("m3", picked = false)
            sheet.model.onRecipient("m4", picked = false)
            assertFalse(sheet.state.needsRecipients)

            sheet.model.onSend()

            assertTrue(sheet.state.needsRecipients)
            assertTrue(sheet.repository.checkIns.isEmpty())
        }

    @Test
    fun opensAgainAsAtFirst() =
        runTest {
            val sheet = sheet()
            sheet.model.onText(CheckInText.Ok)
            sheet.model.onRecipient("m3", picked = false)

            sheet.model.onOpen()

            assertEquals(CheckInText.Arrived, sheet.state.text)
            assertEquals(listOf("m3", "m4"), sheet.state.picked)
        }

    @Test
    fun openedAgainWhileItSendsItIsntSentTwice() =
        runTest {
            val sheet = sheet()
            val answer = CompletableDeferred<Unit>()
            sheet.repository.checkInAnswer = answer
            sheet.model.onSend()

            sheet.model.onOpen()
            sheet.model.onSend()
            assertTrue(sheet.state.sending)

            answer.complete(Unit)
            assertEquals(1, sheet.repository.checkIns.size)
        }

    @Test
    fun saysWhyTheServerRefusedIt() =
        runTest {
            val refusals =
                listOf(
                    problem("/problems/module-switched-off", 409) to CheckInRefusal.ChatOff,
                    problem("/problems/module-permission-too-low", 403) to CheckInRefusal.ChatNotAllowed,
                    problem("/problems/location-member-not-allowed", 422) to CheckInRefusal.RecipientNotAllowed,
                    problem("/problems/rate-limited", 429) to CheckInRefusal.Failed,
                    IllegalStateException("offline") to CheckInRefusal.Failed,
                )
            refusals.forEach { (failure, refusal) ->
                val sheet = sheet()
                sheet.repository.failure = failure

                sheet.model.onSend()

                assertEquals(refusal, sheet.state.refusal, "$failure")
                assertFalse(sheet.state.sending)
                assertTrue(sheet.notices.isEmpty())
            }
        }

    @Test
    fun unpicksTheRecipientsTheServerRefused() =
        runTest {
            val sheet = sheet()
            sheet.repository.failure = problem("/problems/location-member-not-allowed", 422, reasons = listOf("m4"))

            sheet.model.onSend()

            assertEquals(listOf("m3"), sheet.state.picked)
        }

    @Test
    fun aChangeClearsTheRefusal() =
        runTest {
            val sheet = sheet()
            sheet.repository.failure = problem("/problems/module-switched-off", 409)
            sheet.model.onPostToChat(true)
            sheet.model.onSend()
            assertIs<CheckInRefusal>(sheet.state.refusal)

            sheet.model.onPostToChat(false)

            assertNull(sheet.state.refusal)
        }
}
