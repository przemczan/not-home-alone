package com.nothomealone.location.sharing

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class LocationSharingViewModelTest {
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> = flowOf(LoadState.Content(LocationStates.family, LocationStates.LOADED_AT))
        }

    private val clock =
        object : Clock {
            override fun now(): Instant = LocationStates.NOW
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The Sharing tab of [me] on [repository], its notices gathered in [notices], and each switch off in [switchedOff]. */
    private class Tab(
        val model: LocationSharingViewModel,
        val repository: FakeLocationRepository,
        val notices: List<SharingNotice>,
        val switchedOff: List<Instant?>,
        val turnedOnAgain: List<Unit>,
    ) {
        val shown: YourSharing get() = (model.uiState.value.sharing as LoadState.Content).data
        val switchedOn: Int get() = notices.count { it == SharingNotice.SwitchedOn }
    }

    private fun TestScope.tab(
        sharing: SharingSettings = LocationStates.annasSharing,
        me: SignedInMember = LocationStates.annaSignedIn,
        permission: ModulePermission = ModulePermission.Edit,
    ): Tab {
        val repository = FakeLocationRepository(sharing = sharing)
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, me, Family("Nowakowie")))
        val switchedOff = mutableListOf<Instant?>()
        val turnedOnAgain = mutableListOf<Unit>()
        val model =
            LocationSharingViewModel(
                repository,
                members,
                session,
                flowOf(permission),
                clock,
                TimeZone.UTC,
                turnedOnAgain = { turnedOnAgain += Unit },
            ) { switchedOff += it }
        val notices = mutableListOf<SharingNotice>()
        // Keeps the state flow live and gathers the notices, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return Tab(model, repository, notices, switchedOff, turnedOnAgain)
    }

    @Test
    fun showsWhomTheMemberSharesWithAndWhoSeesThem() =
        runTest {
            val shown = tab().shown

            assertEquals(listOf("Tomek", "Ewa"), shown.chosen.map { it.displayName })
            assertEquals(listOf("Tomek", "Jan", "Ewa"), shown.seeing.map { it.displayName })
            assertEquals(listOf("Ola"), shown.shareForAWhileCandidates.map { it.displayName })
            assertTrue(shown.on)
            assertFalse(shown.childWithoutControl)
        }

    @Test
    fun offersOnlyMembersWithAccessToLocation() =
        runTest {
            val shown = tab(sharing = LocationStates.annasSharing.copy(membersWithAccess = setOf("m3", "m4", "m5"))).shown

            assertEquals(listOf("Tomek", "Jan", "Ewa"), shown.choosable.map { it.displayName })
            assertEquals(emptyList(), shown.shareForAWhileCandidates)
        }

    @Test
    fun choosingWhomSavesTheSettingsWhole() =
        runTest {
            val tab = tab()

            tab.model.onShareWith("m2", on = true)

            assertEquals(listOf("m3", "m5", "m2"), tab.shown.settings.shareWith)
            assertEquals(listOf("m3", "m4"), tab.shown.settings.checkInRecipients)
            assertEquals(0, tab.switchedOn)
            assertEquals(emptyList(), tab.switchedOff)
        }

    @Test
    fun theFirstMemberChosenSwitchesSharingOn() =
        runTest {
            val tab = tab(sharing = LocationStates.nobodyChosen)
            assertFalse(tab.shown.on)

            tab.model.onShareWith("m3", on = true)

            assertTrue(tab.shown.on)
            assertEquals(1, tab.switchedOn)
        }

    @Test
    fun pausingForAnHourEndsAnHourFromNow() =
        runTest {
            val tab = tab()

            tab.model.onPause(PauseLength.Hour, LocalTime(18, 0))

            assertEquals(Instant.parse("2026-12-19T15:35:00Z"), tab.shown.pausedUntil)
            assertEquals(listOf<SharingNotice>(SharingNotice.Paused), tab.notices)
            // The phone stops sending at once, and starts again when the pause ends.
            assertEquals(listOf<Instant?>(Instant.parse("2026-12-19T15:35:00Z")), tab.switchedOff)
        }

    @Test
    fun pausingUntilATimeThatPassedTodayEndsTomorrow() =
        runTest {
            val tab = tab()

            tab.model.onPause(PauseLength.UntilTime, LocalTime(8, 0))

            assertEquals(Instant.parse("2026-12-20T08:00:00Z"), tab.shown.pausedUntil)
        }

    @Test
    fun aPauseOffersTheNextEveningOrMorningAtLeastAnHourAhead() {
        fun presetAt(time: String) = pausePreset(Instant.parse("2026-12-19T$time:00Z"), TimeZone.UTC)

        assertEquals(LocalTime(18, 0), presetAt("14:35"))
        assertEquals(LocalTime(8, 0), presetAt("17:30"))
        assertEquals(LocalTime(8, 0), presetAt("03:00"))
    }

    @Test
    fun savingWhomCheckInsGoToKeepsTheRest() =
        runTest {
            val tab = tab()

            tab.model.onCheckInRecipients(listOf("m5"))

            assertEquals(listOf("m5"), tab.shown.settings.checkInRecipients)
            assertEquals(listOf("m3", "m5"), tab.shown.settings.shareWith)
            assertEquals(listOf<SharingNotice>(SharingNotice.CheckInRecipientsSaved), tab.notices)
        }

    @Test
    fun turningOnEndsThePauseAndSwitchesSharingOn() =
        runTest {
            val tab = tab(sharing = LocationStates.annasPause)
            assertFalse(tab.shown.on)

            tab.model.onTurnOn()

            assertEquals(null, tab.shown.pausedUntil)
            assertEquals(1, tab.switchedOn)
        }

    @Test
    fun stoppingLeavesNoPauseAndUndoPutsThePauseBack() =
        runTest {
            val tab = tab(sharing = LocationStates.annasPause)

            tab.model.onStop()

            assertTrue(tab.shown.stopped)
            assertEquals(null, tab.shown.settings.pausedUntil)
            val stopped = assertIs<SharingNotice.Stopped>(tab.notices.single())

            tab.model.onUndoStop(stopped.pausedBefore)

            assertFalse(tab.shown.stopped)
            assertEquals(Instant.parse("2026-12-19T18:00:00Z"), tab.shown.pausedUntil)
            // Back to a pause: nothing goes on yet, and the phone starts again when it ends.
            assertEquals(0, tab.switchedOn)
            assertEquals(listOf(null, Instant.parse("2026-12-19T18:00:00Z")), tab.switchedOff)
        }

    @Test
    fun offWhileOffChangesNothingSoNoUndoTurnsItOn() =
        runTest {
            val tab = tab(sharing = LocationStates.annasSharing.copy(stopped = true))

            tab.model.onStop()

            assertTrue(tab.shown.stopped)
            assertEquals(emptyList(), tab.notices)
        }

    @Test
    fun turningOnAfterOffSwitchesSharingOn() =
        runTest {
            val tab = tab(sharing = LocationStates.annasSharing.copy(stopped = true))

            tab.model.onTurnOn()

            assertFalse(tab.shown.stopped)
            assertEquals(listOf<SharingNotice>(SharingNotice.SwitchedOn), tab.notices)
        }

    @Test
    fun pausingWhileOffPauses() =
        runTest {
            val tab = tab(sharing = LocationStates.annasSharing.copy(stopped = true))

            tab.model.onPause(PauseLength.Hour, LocalTime(18, 0))

            assertFalse(tab.shown.stopped)
            assertEquals(YourLocationMode.Paused, tab.shown.mode)
        }

    @Test
    fun aRefusedChangeGoesBackAndSaysWhy() =
        runTest {
            val tab = tab()
            val refused = ApiProblemException(ApiProblem("/problems/shared-device", "Shared device", 403), Headers.Empty)
            tab.repository.failure = refused

            tab.model.onShareWith("m2", on = true)

            assertEquals(listOf("m3", "m5"), tab.shown.settings.shareWith)
            assertEquals(listOf<SharingNotice>(SharingNotice.Failed(refused)), tab.notices)
            assertFalse(tab.model.uiState.value.busy)
            assertEquals(emptyList(), tab.switchedOff)
        }

    @Test
    fun sharingForAWhileAddsTheMembersUntilTheEndPicked() =
        runTest {
            val tab = tab()

            tab.model.onShareForAWhile(listOf("m2"), ShareLength.UntilTime, LocalTime(18, 0))

            assertEquals("shareForAWhile m2 until 2026-12-19T18:00:00Z", tab.repository.calls.single())
            assertEquals(listOf("m4", "m2"), tab.shown.temporaryShares.flatMap { it.memberIds })
            // Anna shared already.
            assertEquals(listOf<SharingNotice>(SharingNotice.SharedForAWhile), tab.notices)
        }

    @Test
    fun aTemporaryShareUntilStoppedHasNoEnd() =
        runTest {
            val tab = tab()

            tab.model.onShareForAWhile(listOf("m2"), ShareLength.UntilStopped, LocalTime(18, 0))

            assertEquals("shareForAWhile m2 until null", tab.repository.calls.single())
        }

    @Test
    fun sharingForAWhileWithNobodyElseSwitchesSharingOn() =
        runTest {
            val tab = tab(sharing = LocationStates.nobodyChosen)

            tab.model.onShareForAWhile(listOf("m3"), ShareLength.Hour, LocalTime(18, 0))

            assertEquals(listOf(SharingNotice.SharedForAWhile, SharingNotice.SwitchedOn), tab.notices)
        }

    @Test
    fun endingATemporaryShareTakesItAway() =
        runTest {
            val tab = tab()

            tab.model.onStopSharingForAWhile("m4")

            assertEquals(listOf("endTemporaryShare s-jan"), tab.repository.calls)
            assertEquals(emptyList(), tab.shown.temporaryShares)
        }

    @Test
    fun stoppingForOnePersonKeepsTheShareForTheOthers() =
        runTest {
            val both = LocationStates.annasSharing.temporaryShares.map { it.copy(memberIds = listOf("m4", "m2")) }
            val tab = tab(sharing = LocationStates.annasSharing.copy(temporaryShares = both))

            tab.model.onStopSharingForAWhile("m4")

            assertEquals(listOf("shareForAWhile m2 until 2026-12-19T18:00:00Z", "endTemporaryShare s-jan"), tab.repository.calls)
            assertEquals(listOf("m2"), tab.shown.temporaryShares.flatMap { it.memberIds })
        }

    @Test
    fun aTemporaryShareThatEndedIsNoLongerShown() =
        runTest {
            val ended = LocationStates.annasSharing.temporaryShares.map { it.copy(until = LocationStates.NOW) }

            val shown = tab(sharing = LocationStates.annasSharing.copy(temporaryShares = ended)).shown

            assertEquals(emptyList(), shown.temporaryShares)
        }

    @Test
    fun aChildWithoutControlSharesWithEveryParentAndChoosesOnlyTheOtherChildren() =
        runTest {
            val shown = tab(sharing = LocationStates.olasSharing, me = LocationStates.olaSignedIn).shown

            assertTrue(shown.childWithoutControl)
            assertTrue(shown.on)
            assertEquals(listOf("Anna", "Tomek", "Ewa"), shown.parents.map { it.displayName })
            assertEquals(listOf("Jan"), shown.choosable.map { it.displayName })
            assertEquals(listOf("Jan"), shown.shareForAWhileCandidates.map { it.displayName })
        }

    @Test
    fun aChildWithoutControlKeepsNoPauseOrStopTheServerStillHolds() =
        runTest {
            val held = LocationStates.olasSharing.copy(stopped = true, pausedUntil = Instant.parse("2026-12-19T18:00:00Z"))
            val tab = tab(sharing = held, me = LocationStates.olaSignedIn)
            assertFalse(tab.shown.stopped)
            assertEquals(null, tab.shown.pausedUntil)

            tab.model.onShareWith("m4", on = true)

            assertEquals(
                "changeSharing SharingChange(shareWith=[m4], pausedUntil=null, stopped=false, checkInRecipients=[m1, m3])",
                tab.repository.calls.single(),
            )
            // Ola shared with her Parents already.
            assertEquals(0, tab.switchedOn)
        }

    @Test
    fun aChildWithControlSharesAsAParentDoes() =
        runTest {
            val shown = tab(sharing = LocationStates.olasSharing.copy(decidesOwnLocation = true), me = LocationStates.olaSignedIn).shown

            assertFalse(shown.childWithoutControl)
            assertTrue(shown.childWithControl)
            assertFalse(shown.on)
            assertEquals(listOf("Anna", "Tomek", "Jan", "Ewa"), shown.choosable.map { it.displayName })
        }

    @Test
    fun viewOnlyCantShare() =
        runTest {
            assertFalse(tab(permission = ModulePermission.View).shown.canEdit)
        }

    @Test
    fun tryAgainLoadsTheSharingAndTheFamilyAgain() =
        runTest {
            val tab = tab()

            tab.model.refresh()

            // The settings and the family list both (ApiLocationRepositorySharingTest).
            assertEquals(listOf("refreshSharing"), tab.repository.calls)
        }

    @Test
    fun whatNeedsTheOneSwitchOnAsksAndSavesNothing() =
        runTest {
            val off = tab(sharing = LocationStates.annasSharing.copy(location = LocationSwitch.Off, stopped = true))
            val pausedUntil = Instant.parse("2026-12-19T18:00:00Z")
            val paused = tab(sharing = LocationStates.annasSharing.copy(location = LocationSwitch.Paused, pausedUntil = pausedUntil))

            off.model.onTurnOn()
            off.model.onShareWith("m2", on = true)
            paused.model.onTurnOn()
            paused.model.onShareForAWhile(listOf("m2"), ShareLength.UntilStopped, LocalTime(18, 0))

            assertEquals(
                listOf(TurnOnFor.Switch, TurnOnFor.Person("m2")).map(SharingNotice::AskToTurnOn),
                off.notices,
            )
            assertEquals(
                listOf(TurnOnFor.Switch, TurnOnFor.Share(listOf("m2"), until = null)).map(SharingNotice::AskToTurnOn),
                paused.notices,
            )
            assertEquals(emptyList(), off.repository.calls + paused.repository.calls)
        }

    @Test
    fun choosingSomeoneWhileTheOneSwitchIsPausedIsSaved() =
        runTest {
            val pausedUntil = Instant.parse("2026-12-19T18:00:00Z")
            val tab = tab(sharing = LocationStates.annasSharing.copy(location = LocationSwitch.Paused, pausedUntil = pausedUntil))

            tab.model.onShareWith("m2", on = true)

            assertEquals(listOf("m3", "m5", "m2"), tab.shown.settings.shareWith)
            assertEquals(pausedUntil, tab.shown.pausedUntil)
            assertEquals(emptyList(), tab.notices)
        }

    @Test
    fun turningTheOneSwitchOffStopsThePhoneThoughNobodySawTheMember() =
        runTest {
            val tab = tab(sharing = LocationStates.nobodyChosen.copy(location = LocationSwitch.On))

            tab.model.onStop()

            assertEquals(listOf("changeSwitch Off"), tab.repository.calls)
            assertEquals(listOf<Instant?>(null), tab.switchedOff)
        }

    @Test
    fun undoPutsTheOneSwitchBackForExactlyThoseWhoSawTheMember() =
        runTest {
            val before = LocationStates.annasSharing.copy(location = LocationSwitch.On)
            val tab = tab(sharing = before)

            tab.model.onStop()
            tab.model.onUndoStop(pausedBefore = null)

            assertEquals(before, tab.shown.settings)
            assertEquals(1, tab.turnedOnAgain.size)
        }

    @Test
    fun endingAShareForOneWhileTheOneSwitchIsOffStartsNoOther() =
        runTest {
            val share =
                LocationStates.annasSharing.temporaryShares
                    .first()
                    .copy(memberIds = listOf("m2", "m4"))
            val off = LocationStates.nobodyChosen.copy(location = LocationSwitch.Off, stopped = true, temporaryShares = listOf(share))
            val tab = tab(sharing = off)

            tab.model.onStopSharingForAWhile("m2")

            assertEquals(listOf("endTemporaryShare ${share.id}"), tab.repository.calls)
        }
}
