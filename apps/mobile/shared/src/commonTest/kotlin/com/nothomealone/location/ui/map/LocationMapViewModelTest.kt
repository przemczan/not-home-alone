package com.nothomealone.location.ui.map

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.MapWatching
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LocationMapViewModelTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Anna's Map tab on [repository], its watching sent in the test's own scope. */
    private fun TestScope.model(repository: FakeLocationRepository): LocationMapViewModel {
        val watching = MapWatching(repository, CoroutineScope(backgroundScope.coroutineContext + UnconfinedTestDispatcher(testScheduler)))
        val model = LocationMapViewModel(repository, watching)
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun showsWhoSharesNewestFirstWithTheDaysOfHistoryKept() =
        runTest {
            val state = model(FakeLocationRepository()).uiState.value

            assertEquals(listOf("m2", "m3", "m4"), (state.members as LoadState.Content).data.sharing.map { it.member.id })
            assertEquals(7, state.historyDays)
        }

    @Test
    fun aMemberPickedOpensTheirCardAndClosingItGoesBackToTheList() =
        runTest {
            val model = model(FakeLocationRepository())

            model.select("m3")
            assertEquals(
                "Tomek",
                model.uiState.value.selected
                    ?.member
                    ?.displayName,
            )

            model.select(null)
            assertNull(model.uiState.value.selected)
        }

    @Test
    fun theCardClosesWhenItsMemberLeavesTheList() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.select("m3")

            repository.membersState.value = LoadState.Content(LocationStates.sharing.take(1), LocationStates.LOADED_AT)

            assertNull(model.uiState.value.selected)
        }

    @Test
    fun theShownMapWatchesItsMembersAndRenewsEveryMinute() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)

            model.mapShown()
            runCurrent()
            advanceTimeBy(1.minutes + 1.seconds)

            assertEquals(listOf("setWatching m2,m3,m4", "setWatching m2,m3,m4"), repository.calls)
            model.mapHidden()
        }

    @Test
    fun theMapWatchesAgainWhenItsMembersChange() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.mapShown()
            runCurrent()

            repository.membersState.value = LoadState.Content(LocationStates.sharing.take(2), LocationStates.LOADED_AT)
            runCurrent()

            assertEquals(listOf("setWatching m2,m3,m4", "setWatching m2,m3"), repository.calls)
            model.mapHidden()
        }

    @Test
    fun aHiddenMapStopsWatchingAndRenewsNoMore() =
        runTest {
            val repository = FakeLocationRepository()
            val model = model(repository)
            model.mapShown()
            runCurrent()

            model.mapHidden()
            advanceTimeBy(2.minutes)

            assertEquals(listOf("setWatching m2,m3,m4", "setWatching "), repository.calls)
        }

    @Test
    fun nothingIsWatchedUntilTheListLoads() =
        runTest {
            val repository = FakeLocationRepository()
            repository.membersState.value = LoadState.Loading
            val model = model(repository)

            model.mapShown()
            runCurrent()

            assertEquals(emptyList(), repository.calls)
            model.mapHidden()
        }

    @Test
    fun tryAgainLoadsTheListAgain() =
        runTest {
            val repository = FakeLocationRepository()

            model(repository).refresh()

            assertEquals(listOf("refreshMembersOnMap"), repository.calls)
        }
}
