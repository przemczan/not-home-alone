package com.nothomealone.location.connections

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.location.FakeConnectionsChoiceRepository
import com.nothomealone.location.LocationStates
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
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class ConnectionsChoiceViewModelTest {
    private val off = LocationStates.annaKnown.copy(mayKnow = false, withoutSharing = false)
    private var refused = 0

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun TestScope.shown(repository: FakeConnectionsChoiceRepository) =
        ConnectionsChoiceViewModel(repository, onRefused = { refused++ }).also { model ->
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        }

    @Test
    fun aYesShowsWhileItIsSavedAndCoversSendingWithoutSharing() =
        runTest {
            val repository = FakeConnectionsChoiceRepository(off).apply { answer = CompletableDeferred() }
            val model = shown(repository)

            model.onChange(true)

            assertTrue(model.uiState.value.busy)
            assertTrue(assertNotNull(model.uiState.value.known).mayKnow)
            assertFalse(assertNotNull(model.uiState.value.known).isEarlierYes)

            repository.answer?.complete(Unit)

            assertFalse(model.uiState.value.busy)
            assertTrue(assertNotNull(model.uiState.value.known).mayKnow)
        }

    @Test
    fun aRefusedChangeGoesBackSaysWhyAndLoadsAgain() =
        runTest {
            val refusal = ApiProblemException(ApiProblem("/problems/forbidden", "Forbidden", 403), Headers.Empty)
            val repository = FakeConnectionsChoiceRepository(off).apply { failure = refusal }
            val model = shown(repository)

            model.onChange(true)

            assertEquals(off, model.uiState.value.known)
            assertEquals(refusal, model.uiState.value.failure)
            assertEquals(listOf("setMayKnow me true", "refresh me"), repository.calls)
            assertEquals(1, refused)
        }

    @Test
    fun aChildCantChangeWhatAParentDecides() =
        runTest {
            val repository = FakeConnectionsChoiceRepository(LocationStates.annaKnown.copy(parentDecides = true))
            val model = shown(repository)

            model.onChange(false)

            assertEquals(emptyList(), repository.calls)
        }
}
