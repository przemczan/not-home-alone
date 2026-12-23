package com.nothomealone.settings.sessions

import app.cash.turbine.test
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.SessionEnded
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.StartedViewModels
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertSame
import kotlin.test.assertTrue
import kotlin.time.Instant

/** The sessions in memory, in the server's order: each call goes to [calls], unless [failure] or a [gate] holds it. */
class FakeSessionsRepository(
    initial: List<OwnSession>,
    private val calls: MutableList<String>,
) : SessionsRepository {
    val state = MutableStateFlow<LoadState<List<OwnSession>>>(LoadState.Content(initial, LOADED_AT))
    var failure: Exception? = null
    var gate: CompletableDeferred<Unit>? = null
    var refreshes = 0
    override val sessions = state

    override suspend fun refresh() {
        refreshes++
    }

    override suspend fun endSession(sessionId: String) {
        gate?.await()
        failure?.let { throw it }
        calls += "DELETE $sessionId"
    }

    override suspend fun endAllSessions() {
        gate?.await()
        failure?.let { throw it }
        calls += "DELETE all"
    }

    private companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-16T10:00:00Z")
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class SessionsViewModelTest {
    private val calls = mutableListOf<String>()

    // The server's order: last used first, which may put another device before this phone.
    private val repository =
        FakeSessionsRepository(listOf(SessionsStates.tablet, SessionsStates.thisPhone, SessionsStates.laptop), calls)
    private val sessionEnded = SessionEnded { calls += "signed out on the phone" }

    private val directory = Files.createTempDirectory("sessions-view-model-test")
    private lateinit var fixture: SignedInFixture

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private fun TestScope.model(): SessionsViewModel {
        fixture = SignedInFixture(backgroundScope, directory, mutableListOf(QueuedChangesCounter { 3 }))
        val model = viewModels.add(SessionsViewModel(repository, sessionEnded, fixture.auth, OfflineState(JvmNetworkMonitor())))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun SessionsViewModel.shown(): List<OwnSession> = assertIs<LoadState.Content<List<OwnSession>>>(uiState.value.sessions).data

    private fun notFound() = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)

    @Test
    fun thisPhoneComesFirstThenTheOthersByLastUse() =
        runTest {
            val model = model()

            assertEquals(listOf(SessionsStates.thisPhone, SessionsStates.laptop, SessionsStates.tablet), model.shown())
        }

    @Test
    fun endingASessionTakesItsRowAwayAtOnce() =
        runTest {
            val model = model()
            val gate = CompletableDeferred<Unit>()
            repository.gate = gate

            model.notices.test {
                model.onEndSession(SessionsStates.laptop)

                assertEquals(listOf(SessionsStates.thisPhone, SessionsStates.tablet), model.shown())
                gate.complete(Unit)
                assertEquals(SessionsNotice.Ended(SessionsStates.laptop), awaitItem())
            }
            assertEquals(listOf("DELETE ${SessionsStates.laptop.id}"), calls)
            assertEquals(listOf(SessionsStates.thisPhone, SessionsStates.tablet), model.shown())
        }

    @Test
    fun aSessionThatCouldNotBeEndedComesBackAndSaysSo() =
        runTest {
            val model = model()
            val gate = CompletableDeferred<Unit>()
            val offline = IllegalStateException("offline")
            repository.gate = gate
            repository.failure = offline

            model.notices.test {
                model.onEndSession(SessionsStates.tablet)
                assertEquals(listOf(SessionsStates.thisPhone, SessionsStates.laptop), model.shown())

                gate.complete(Unit)

                assertSame(offline, assertIs<SessionsNotice.EndFailed>(awaitItem()).cause)
            }
            assertEquals(SessionsStates.anna, model.shown())
            assertEquals(0, repository.refreshes)
        }

    @Test
    fun aSessionEndedElsewhereMeanwhileLeavesAndTheListLoadsAgain() =
        runTest {
            val model = model()
            repository.failure = notFound()

            model.notices.test {
                model.onEndSession(SessionsStates.laptop)
                expectNoEvents()
            }
            assertEquals(listOf(SessionsStates.thisPhone, SessionsStates.tablet), model.shown())
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun thisPhonesSessionIsNotEndedHere() =
        runTest {
            val model = model()

            model.onEndSession(SessionsStates.thisPhone)

            assertEquals(emptyList(), calls)
            assertEquals(SessionsStates.anna, model.shown())
        }

    @Test
    fun signingThisPhoneOutAsksAndCountsWhatWasNotSent() =
        runTest {
            val model = model()

            model.onSignOut()
            assertEquals(SignOutQuestion(unsentChanges = 3), model.uiState.value.signOut)
            model.onCancelSignOut()

            assertNull(model.uiState.value.signOut)
            assertEquals(emptyList(), calls)
        }

    @Test
    fun endingAllAsksFirstThenEndsThemAndSignsThisPhoneOut() =
        runTest {
            val model = model()

            model.onEndAllSessions()

            assertTrue(model.uiState.value.confirmingEndAll)
            assertEquals(emptyList(), calls)

            model.onEndAllConfirmed()

            assertFalse(model.uiState.value.confirmingEndAll)
            assertEquals(listOf("DELETE all", "signed out on the phone"), calls)
        }

    @Test
    fun cancellingTheQuestionEndsNothing() =
        runTest {
            val model = model()

            model.onEndAllSessions()
            model.onEndAllDismissed()

            assertFalse(model.uiState.value.confirmingEndAll)
            assertEquals(emptyList(), calls)
        }

    @Test
    fun sessionsThatCouldNotAllBeEndedSaySoAndKeepThisPhoneSignedIn() =
        runTest {
            val model = model()
            val gate = CompletableDeferred<Unit>()
            repository.gate = gate
            repository.failure = IllegalStateException("offline")

            model.notices.test {
                model.onEndAllSessions()
                model.onEndAllConfirmed()
                assertTrue(model.uiState.value.endingAll)

                gate.complete(Unit)

                assertIs<SessionsNotice.EndFailed>(awaitItem())
            }
            assertFalse(model.uiState.value.endingAll)
            assertEquals(emptyList(), calls)
            assertEquals(SessionsStates.anna, model.shown())
        }

    @Test
    fun refreshingLoadsTheSessionsAgain() =
        runTest {
            val model = model()

            model.refresh()

            assertEquals(1, repository.refreshes)
        }
}
