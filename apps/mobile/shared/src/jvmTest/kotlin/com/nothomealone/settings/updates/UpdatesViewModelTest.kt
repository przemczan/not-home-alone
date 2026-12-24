package com.nothomealone.settings.updates

import com.nothomealone.auth.Family
import com.nothomealone.auth.MetaCheck
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.version.VersionGate
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.io.IOException
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

@OptIn(ExperimentalCoroutinesApi::class)
class UpdatesViewModelTest {
    private val queryCache = QueryCache()

    /** The paths the version check asked, on its own thread. */
    private val metaRequests = CopyOnWriteArrayList<String>()

    private val versionGate =
        VersionGate(
            MetaCheck(
                testApiClient { request ->
                    metaRequests += request.url.encodedPath
                    respond("", HttpStatusCode.NotFound, headersOf(HttpHeaders.ContentType, "text/plain"))
                },
            ),
        )

    private val session =
        MutableStateFlow<SessionState>(
            SessionState.SignedIn(
                server = checkNotNull(ServerAddress.fromSaved("home.example")),
                member = SignedInMember("m1", "Anna Nowak", isAdmin = true),
                family = Family("Nowak"),
            ),
        )

    private val fixedClock =
        object : Clock {
            override fun now(): Instant = UpdatesStates.loadedAt
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The ViewModel with its state collected, as the screen does; [following] also follows runs, as a started screen does. */
    private fun TestScope.model(
        repository: FakeUpdatesRepository,
        following: Boolean = true,
    ): Pair<UpdatesViewModel, Job?> {
        val model =
            UpdatesViewModel(
                repository,
                queryCache,
                versionGate,
                session,
                OfflineState(JvmNetworkMonitor()),
                testScheduler.timeSource,
                fixedClock,
            )
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        val job = if (following) backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.followRuns() } else null
        return model to job
    }

    private val UpdatesViewModel.card: UpdateCard? get() = uiState.value.card

    @Test
    fun itShowsTheOverviewTheRepositoryLoads() =
        runTest {
            val repository = FakeUpdatesRepository()
            val (model) = model(repository)

            assertEquals(UpdatesStates.content(UpdatesStates.newer), model.uiState.value.overview)
            assertNull(model.card)
            // Nothing runs, so nothing is followed.
            assertEquals(0, repository.polls)

            model.refresh()
            assertEquals(listOf("refresh"), repository.calls)
        }

    @Test
    fun checkNowShowsTheNewOverview() =
        runTest {
            val checked = UpdatesStates.newer.copy(check = UpdatesStates.newer.check.copy(lastCheckedAt = UpdatesStates.loadedAt))
            val repository = FakeUpdatesRepository().apply { checkAnswer = checked }
            val (model) = model(repository)

            model.checkNow()

            assertEquals(UpdatesStates.content(checked), model.uiState.value.overview)
            assertEquals(false, model.uiState.value.checking)
            assertNull(model.uiState.value.checkError)
        }

    @Test
    fun checkingTooOftenSaysWhenToTryAgain() =
        runTest {
            val repository =
                FakeUpdatesRepository().apply {
                    checkFailure = UpdatesStates.problem(UpdateProblems.RATE_LIMITED, 429, headersOf(HttpHeaders.RetryAfter, "90"))
                }
            val (model) = model(repository)

            model.checkNow()

            // 09:01:30, rounded up to the minute.
            assertEquals(CheckNowError.RateLimited(Instant.parse("2026-12-18T09:02:00Z")), model.uiState.value.checkError)

            repository.checkFailure = UpdatesStates.problem(UpdateProblems.RATE_LIMITED, 429)
            model.checkNow()
            assertEquals(CheckNowError.RateLimited(null), model.uiState.value.checkError)
        }

    @Test
    fun checkingWithChecksOffSaysSo() =
        runTest {
            val repository = FakeUpdatesRepository().apply { checkFailure = UpdatesStates.problem(UpdateProblems.RELEASE_CHECK_OFF) }
            val (model) = model(repository)

            model.checkNow()

            assertEquals(CheckNowError.ChecksOff, model.uiState.value.checkError)
        }

    @Test
    fun installAsksToConfirmThenInstallsWithoutASecondTap() =
        runTest {
            val repository = FakeUpdatesRepository().apply { recentSignIn.recent = false }
            val (model) = model(repository)

            model.install()

            assertEquals(1, repository.recentSignIn.asked)
            assertTrue(model.uiState.value.installing)
            assertNull(model.card)

            repository.recentSignIn.confirm()

            assertEquals(listOf("install 1.7.0", "install 1.7.0"), repository.calls)
            assertEquals(false, model.uiState.value.installing)
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Downloading), serverAway = false), model.card)
        }

    @Test
    fun eachRefusalSaysWhy() =
        runTest {
            val refusals =
                mapOf(
                    UpdateProblems.UPDATE_IN_PROGRESS to InstallError.InProgress,
                    UpdateProblems.UPDATE_NOT_NEWER to InstallError.NotNewer,
                    UpdateProblems.UPDATE_NOT_LATEST to InstallError.NotLatest,
                    UpdateProblems.UPDATES_UNAVAILABLE to InstallError.Unavailable,
                )
            val repository = FakeUpdatesRepository()
            val (model) = model(repository)
            refusals.forEach { (type, error) ->
                repository.installFailure = UpdatesStates.problem(type)
                model.install()
                assertEquals(error, model.uiState.value.installError, type)
                assertNull(model.card)
            }
            val offline = IOException("offline")
            repository.installFailure = offline
            model.install()
            assertEquals(InstallError.Other(offline), model.uiState.value.installError)
        }

    @Test
    fun aRunIsFollowedThroughTheRestartToItsResultThenEverythingLoadsAgain() =
        runTest {
            val repository = FakeUpdatesRepository()
            repository.runAnswers += { UpdatesStates.running(UpdateRunStep.Installing) }
            repository.runAnswers += { throw IOException("restarting") }
            repository.runAnswers += { UpdatesStates.succeeded }
            val (model) = model(repository)
            var fetches = 0
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { queryCache.observe("probe") { ++fetches }.collect {} }

            model.install()
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Downloading), serverAway = false), model.card)

            advanceTimeBy(2.seconds + 1.milliseconds)
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = false), model.card)

            advanceTimeBy(2.seconds)
            // The server is away: the last answer stays, restarting.
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = true), model.card)

            advanceTimeBy(2.seconds)
            assertEquals(UpdateCard.Result(UpdatesStates.succeeded), model.card)
            assertEquals(2, fetches)
            withContext(Dispatchers.Default) { withTimeout(5.seconds) { while (metaRequests.isEmpty()) delay(10) } }
            assertEquals(listOf("/api/meta"), metaRequests)

            // Done: the card shows what can be done, and nothing is followed any longer.
            val polls = repository.polls
            model.done()
            assertNull(model.card)
            advanceTimeBy(1.minutes)
            assertEquals(polls, repository.polls)
        }

    @Test
    fun whileTheServerIsAwayTheOverviewsFailedLoadsAreHidden() =
        runTest {
            val repository = FakeUpdatesRepository()
            repository.runAnswers += { throw IOException("restarting") }
            val (model) = model(repository)

            model.install()
            advanceTimeBy(2.seconds + 1.milliseconds)
            repository.overviewState.value =
                LoadState.Content(UpdatesStates.newer, UpdatesStates.loadedAt, staleError = IOException("restarting"))

            val overview = assertIs<LoadState.Content<UpdatesOverview>>(model.uiState.value.overview)
            assertNull(overview.staleError)
        }

    @Test
    fun aServerAwayForTenMinutesIsLostAndTryAgainFollowsAnew() =
        runTest {
            val repository = FakeUpdatesRepository()
            repository.runAnswers += { throw IOException("gone") }
            val (model) = model(repository)

            model.install()
            advanceTimeBy(11.minutes)

            assertEquals(UpdateCard.Lost, model.card)
            val polls = repository.polls
            advanceTimeBy(1.minutes)
            assertEquals(polls, repository.polls)

            repository.runAnswers.clear()
            repository.runAnswers += { UpdatesStates.running(UpdateRunStep.Restarting) }
            model.followAgain()
            runCurrent()

            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Restarting), serverAway = false), model.card)
        }

    @Test
    fun aRefusalWhileFollowingShowsTheError() =
        runTest {
            val forbidden = UpdatesStates.problem("/problems/forbidden", 403)
            val repository = FakeUpdatesRepository()
            repository.runAnswers += { throw forbidden }
            val (model) = model(repository)

            model.install()
            advanceTimeBy(2.seconds + 1.milliseconds)

            assertEquals(UpdateCard.FollowFailed(forbidden), model.card)
        }

    @Test
    fun openingOnARunGoingOnFollowsIt() =
        runTest {
            val repository = FakeUpdatesRepository(UpdatesStates.newer.copy(run = UpdatesStates.running(UpdateRunStep.Checking)))
            repository.runAnswers += { UpdatesStates.running(UpdateRunStep.BackingUp) }
            val (model) = model(repository)
            runCurrent()

            assertEquals(1, repository.polls)
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false), model.card)
        }

    @Test
    fun aRunGoingOnShowsItsProgressEvenBeforeItIsFollowed() =
        runTest {
            val repository = FakeUpdatesRepository(UpdatesStates.newer.copy(run = UpdatesStates.running(UpdateRunStep.Checking)))
            val (model) = model(repository, following = false)

            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Checking), serverAway = false), model.card)
            assertEquals(0, repository.polls)
        }

    @Test
    fun doneBeforeTheOverviewLoadsAgainShowsNoProgressOfTheRunThatEnded() =
        runTest {
            val repository = FakeUpdatesRepository(UpdatesStates.newer.copy(run = UpdatesStates.running(UpdateRunStep.Restarting)))
            repository.runAnswers += { UpdatesStates.succeeded }
            val (model) = model(repository)
            runCurrent()
            assertEquals(UpdateCard.Result(UpdatesStates.succeeded), model.card)

            // The overview hasn't loaded again yet, so it still shows the run going.
            model.done()

            assertNull(model.card)
            val polls = repository.polls
            advanceTimeBy(1.minutes)
            assertEquals(polls, repository.polls)
        }

    @Test
    fun leavingTheScreenStopsFollowingAndComingBackFollowsAnew() =
        runTest {
            val repository = FakeUpdatesRepository()
            repository.runAnswers += { UpdatesStates.running(UpdateRunStep.Installing) }
            val (model, job) = model(repository)

            model.install()
            advanceTimeBy(4.seconds + 1.milliseconds)
            assertEquals(2, repository.polls)

            job?.cancel()
            advanceTimeBy(1.minutes)
            assertEquals(2, repository.polls)

            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.followRuns() }
            runCurrent()
            // Back on the screen: asked at once, not from Install update's answer.
            assertEquals(3, repository.polls)
            assertEquals(UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = false), model.card)
        }

    @Test
    fun aRunEndingAtOnceShowsItsResult() =
        runTest {
            val repository = FakeUpdatesRepository().apply { installAnswer = UpdatesStates.rolledBack }
            val (model) = model(repository)

            model.install()

            assertEquals(UpdateCard.Result(UpdatesStates.rolledBack), model.card)
            assertEquals(0, repository.polls)
        }

    @Test
    fun anInterruptedResultGoesOnceTheOverviewShowsItRecovered() =
        runTest {
            val repository = FakeUpdatesRepository().apply { installAnswer = UpdatesStates.interruptedRun }
            val (model) = model(repository)
            model.install()

            // An overview from before the run ended says nothing new.
            repository.overviewState.value =
                UpdatesStates.content(UpdatesStates.newer.copy(run = UpdatesStates.running(UpdateRunStep.Installing)))
            assertEquals(UpdateCard.Result(UpdatesStates.interruptedRun), model.card)

            repository.overviewState.value = UpdatesStates.content(UpdatesStates.newer.copy(run = UpdatesStates.rolledBack))
            assertNull(model.card)
        }

    @Test
    fun betasSwitchedBackWhileTheySaveAreSavedNext() =
        runTest {
            val answer = CompletableDeferred<Unit>()
            val repository = FakeUpdatesRepository().apply { betasAnswer = answer }
            val (model) = model(repository)

            model.setIncludeBetas(true)
            model.setIncludeBetas(false)
            assertEquals(false, model.uiState.value.includeBetas)
            answer.complete(Unit)

            assertEquals(listOf("betas true", "betas false"), repository.calls)
            assertEquals(false, model.uiState.value.includeBetas)
        }

    @Test
    fun includingBetasIsSavedAtOnceAndPutBackWhenItFails() =
        runTest {
            val repository = FakeUpdatesRepository()
            val (model) = model(repository)

            model.setIncludeBetas(true)
            assertEquals(true, model.uiState.value.includeBetas)

            val offline = IOException("offline")
            repository.betasFailure = offline
            model.setIncludeBetas(false)

            assertEquals(listOf("betas true", "betas false"), repository.calls)
            assertEquals(true, model.uiState.value.includeBetas)
            assertEquals(offline, model.uiState.value.betasError)
        }
}
