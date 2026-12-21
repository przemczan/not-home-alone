package com.nothomealone.location.ui.history

import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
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
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class LocationHistoryViewModelTest {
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

    /** Anna, an admin, on Ola's history, or on [memberId]'s. */
    private fun TestScope.model(
        repository: FakeLocationRepository,
        memberId: String = "m2",
    ): LocationHistoryViewModel {
        val anna = SignedInMember("m1", "Anna", isAdmin = true, role = MemberRole.Parent)
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, anna, Family("Nowakowie")))
        val model = LocationHistoryViewModel(memberId, repository, members, session, clock, TimeZone.UTC)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun opensOnTodayWithTheMembersPath() =
        runTest {
            val repository = FakeLocationRepository()
            repository.historyOf(LocationStates.TODAY).value = LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT)

            val state = model(repository).uiState.value

            assertEquals(LocationStates.TODAY, state.day)
            assertEquals("Ola", state.member?.displayName)
            assertEquals(LocationStates.olasDay, (state.positions as LoadState.Content).data)
            assertTrue(state.canSetUpMap)
        }

    @Test
    fun theDayBeforeLoadsThatDaysPathAndTheDayAfterComesBackToToday() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)

            model.showDayBefore()
            assertEquals(LocalDate(2026, 12, 18), model.uiState.value.day)
            assertTrue(model.uiState.value.canGoOn)

            model.showDayAfter()
            assertEquals(LocationStates.TODAY, model.uiState.value.day)
            assertFalse(model.uiState.value.canGoOn)
            assertEquals(listOf("history m2 2026-12-19", "history m2 2026-12-18", "history m2 2026-12-19"), repository.calls)
        }

    @Test
    fun aSecondQuickTapCountsWhileTheDayBeforeStillLoads() =
        runTest {
            val repository = FakeLocationRepository()
            repository.unanswered += LocalDate(2026, 12, 18)
            val model = model(repository)

            model.showDayBefore()
            assertEquals(LocationStates.TODAY, model.uiState.value.day)
            model.showDayBefore()

            assertEquals(LocalDate(2026, 12, 17), model.uiState.value.day)
        }

    @Test
    fun theDayPickerStopsAtTheOldestDayKept() =
        runTest {
            val model = model(FakeLocationRepository(historyDays = 2))

            model.showDayBefore()
            assertTrue(model.uiState.value.canGoBack)
            model.showDayBefore()

            assertEquals(LocalDate(2026, 12, 17), model.uiState.value.day)
            assertFalse(model.uiState.value.canGoBack)
        }

    @Test
    fun keepingTheNewestOnlyLeavesTodayAlone() =
        runTest {
            val state = model(FakeLocationRepository(historyDays = 0)).uiState.value

            assertFalse(state.canGoBack)
            assertFalse(state.canGoOn)
        }

    @Test
    fun tryAgainLoadsTheDayShownAgain() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.showDayBefore()

            model.refresh()

            assertEquals("refreshHistory m2 2026-12-18", repository.calls.last())
        }

    @Test
    fun onHerOwnHistoryDeletingAsksFirstThenDeletesIt() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository, memberId = "m1")
            val notices = mutableListOf<HistoryNotice>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
            assertTrue(model.uiState.value.isYou)

            model.onDeleteHistory()
            assertTrue(model.uiState.value.askingToDelete)
            model.onDeleteHistoryConfirmed()

            assertFalse(model.uiState.value.askingToDelete)
            assertEquals(listOf("deleteHistory m1"), repository.calls.filter { it.startsWith("delete") })
            assertEquals(listOf<HistoryNotice>(HistoryNotice.Deleted), notices)
        }

    @Test
    fun cancellingTheDeleteDeletesNothing() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository, memberId = "m1")

            model.onDeleteHistory()
            model.onDeleteHistoryDismissed()

            assertFalse(model.uiState.value.askingToDelete)
            assertEquals(emptyList(), repository.calls.filter { it.startsWith("delete") })
        }
}
