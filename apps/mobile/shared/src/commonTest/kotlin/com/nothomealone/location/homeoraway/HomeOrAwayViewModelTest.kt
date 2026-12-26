package com.nothomealone.location.homeoraway

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.FakeLocationRepository
import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.HomeOrAwayChoice
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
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
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class HomeOrAwayViewModelTest {
    private val repository = FakeLocationRepository()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.model(
        choice: HomeOrAwayChoice?,
        childId: String? = null,
    ): HomeOrAwayViewModel {
        repository.homeOrAwayState.value = LoadState.Content(choice, LocationStates.LOADED_AT)
        val model = HomeOrAwayViewModel(repository, childId)
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private val HomeOrAwayViewModel.on: Boolean? get() = uiState.value.known?.connectionsMayKnow

    @Test
    fun nothingIsOfferedOnAnOlderServerNorWhileItLoads() =
        runTest {
            val model = model(choice = null)
            assertFalse(model.uiState.value.offered)

            repository.homeOrAwayState.value = LoadState.Loading
            assertFalse(model.uiState.value.offered)

            repository.homeOrAwayState.value = LoadState.Error(IllegalStateException("offline"))
            assertTrue(model.uiState.value.offered)
        }

    /** What was told before a change isn't shown as what is told after it. */
    @Test
    fun aChangeShowsAtOnceAndOnlyOneGoesAtATime() =
        runTest {
            val model = model(LocationStates.annaAway)
            val answer = CompletableDeferred<Unit>()
            repository.homeOrAwayAnswer = answer

            model.onChange(false)
            model.onChange(true)

            assertEquals(false, model.on)
            val shown = model.uiState.value.known
            assertNull(shown?.state)
            answer.complete(Unit)
            assertEquals(false, model.on)
            assertEquals(listOf("setHomeOrAway me false"), repository.calls)
        }

    @Test
    fun aChangeThatCouldntBeSavedGoesBackAndSaysSoUntilThePanelCloses() =
        runTest {
            val model = model(LocationStates.annaAway)
            repository.failure = IllegalStateException("offline")

            model.onChange(false)

            assertEquals(LocationStates.annaAway, model.uiState.value.known)
            assertTrue(model.uiState.value.notSaved)
            model.onClosed()
            assertFalse(model.uiState.value.notSaved)
        }

    /** A refusal may mean that a Parent decides now. */
    @Test
    fun aRefusedChangeReadsAgainWhoDecides() =
        runTest {
            val model = model(LocationStates.annaAway)
            repository.failure =
                ApiProblemException(ApiProblem("/problems/child-without-control", "Refused", 403), Headers.Empty)

            model.onChange(false)

            assertEquals(listOf("setHomeOrAway me false", "refreshHomeOrAway me", "refreshSharing"), repository.calls)
        }

    @Test
    fun aChildWithoutControlChangesNothingAndTheirParentDoes() =
        runTest {
            val decidedByParent = LocationStates.annaAway.copy(parentDecides = true)

            model(decidedByParent).onChange(false)
            assertEquals(emptyList(), repository.calls)

            model(decidedByParent, childId = "m2").onChange(false)
            assertEquals(listOf("setHomeOrAway m2 false"), repository.calls)
        }
}
