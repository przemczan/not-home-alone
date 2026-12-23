package com.nothomealone.settings.updates

import app.cash.turbine.test
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.InstallMethod
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignIn
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterIsInstance
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** Settings › Updates against a mock server, through the real Confirm it's you, which Anna answers when asked. */
@OptIn(ExperimentalCoroutinesApi::class)
class ApiUpdatesRepositoryTest {
    private val directory = Files.createTempDirectory("api-updates-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String) = true
        }

    private lateinit var fixture: SignedInFixture
    private lateinit var recentSignIn: RecentSignIn

    /** Install update answers `recent-sign-in-required` until Anna confirms. */
    private var confirmNeeded = false
    private var confirmed = false

    /** Each request's answer, by "METHOD path": its status and body, a body starting `/problems/` sent as that problem. */
    private val answers = mutableMapOf<String, Pair<HttpStatusCode, String>>()

    /** The web paths the writes were run with. */
    private val webPaths = mutableListOf<String>()

    private suspend fun TestScope.repository(): ApiUpdatesRepository {
        fixture = SignedInFixture(backgroundScope, directory)
        fixture.handler = { request ->
            val key = "${request.method.value} ${request.url.encodedPath}"
            val answer = answers[key]
            when {
                key == "GET /api/v1/account/sign-in-methods" -> {
                    respond(PASSWORD_ONLY, headers = fixture.jsonHeaders)
                }

                key == "POST /api/v1/session/confirm" -> {
                    confirmed = true
                    respond(signedInSessionJson(), headers = fixture.jsonHeaders)
                }

                confirmNeeded && !confirmed && key == "POST /api/v1/updates/install" -> {
                    respond(problem("/problems/recent-sign-in-required", 403), HttpStatusCode.Forbidden, problemJsonHeaders)
                }

                answer == null -> {
                    respond(problem("/problems/not-found", 404), HttpStatusCode.NotFound, problemJsonHeaders)
                }

                answer.second.startsWith("/problems/") -> {
                    respond(problem(answer.second, answer.first.value), answer.first, problemJsonHeaders)
                }

                else -> {
                    respond(answer.second, answer.first, fixture.jsonHeaders)
                }
            }
        }
        fixture.signIn()
        val signedInApi = SignedInApi(fixture.client, fixture.auth.session)
        recentSignIn =
            RecentSignIn(signedInApi, fixture.auth.session, browser, NativePasskeys(PasskeyPrompt.Unavailable, MutableStateFlow(null)))
        val recording =
            object : RecentSignInRunner {
                override suspend fun <T> run(
                    webPath: String,
                    act: ConfirmedAct?,
                    write: suspend () -> T,
                ): RecentSignInResult<T> {
                    webPaths += webPath
                    return recentSignIn.run(webPath, act, write)
                }
            }
        return ApiUpdatesRepository(QueryCache(), signedInApi, recording)
    }

    private fun answer(
        key: String,
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ) {
        answers[key] = status to body
    }

    private fun problem(
        type: String,
        status: Int,
    ) = """{"type":"$type","title":"Refused","status":$status}"""

    private fun seen() = fixture.requests.map { "${it.method} ${it.path}" }

    /**
     * An overview without `older`, `source` and `git`, as a server from before them answers, which still loads with
     * `older` false, from releases.
     */
    private fun overviewJson(
        latest: String = "1.4.0",
        failure: String = "null",
        run: String = "null",
    ) = """
        {"installMethod":"script","running":{"version":"1.3.0","architecture":"arm64"},
         "repository":"family-apps/nothomealone",
         "check":{"enabled":true,"lastCheckedAt":"2026-12-18T09:00:00.000Z","lastFailedAt":null,"failure":$failure},
         "latest":{"version":"$latest","url":"https://github.com/family-apps/nothomealone/releases/tag/v$latest",
                   "notes":"Shopping lists sort by aisle.","publishedAt":"2026-12-17T12:00:00.000Z"},
         "newer":true,"sameTrack":true,"availability":"available","run":$run}
        """.trimIndent()

    private fun runJson(
        state: String,
        step: String,
        reason: String = "null",
        finishedAt: String = "null",
    ) = """{"requestId":"7b1c6f5e-1d2a-4c55-9a8e-2f0b3c4d5e6f","fromVersion":"1.3.0","toVersion":"1.4.0",
            "state":"$state","step":"$step","reason":$reason,"startedAt":"2026-12-18T10:00:00.000Z","finishedAt":$finishedAt}"""

    private fun updatesJson(run: String) = """{"availability":"available","run":$run}"""

    private val downloading =
        UpdateRun(
            requestId = "7b1c6f5e-1d2a-4c55-9a8e-2f0b3c4d5e6f",
            fromVersion = "1.3.0",
            toVersion = "1.4.0",
            state = UpdateRunState.Running,
            step = UpdateRunStep.Downloading,
            reason = null,
            startedAt = Instant.parse("2026-12-18T10:00:00Z"),
            finishedAt = null,
        )

    private fun overview(
        failure: ReleaseCheckFailure? = null,
        run: UpdateRun? = null,
    ) = UpdatesOverview(
        installMethod = InstallMethod.Script,
        running = RunningRelease("1.3.0", Architecture.Arm64),
        repository = "family-apps/nothomealone",
        check = ReleaseCheck(enabled = true, lastCheckedAt = Instant.parse("2026-12-18T09:00:00Z"), lastFailedAt = null, failure = failure),
        latest =
            Release(
                version = "1.4.0",
                url = "https://github.com/family-apps/nothomealone/releases/tag/v1.4.0",
                notes = "Shopping lists sort by aisle.",
                publishedAt = Instant.parse("2026-12-17T12:00:00Z"),
            ),
        newer = true,
        sameTrack = true,
        availability = UpdateAvailability.Available,
        run = run,
    )

    @Test
    fun loadsTheOverview() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/updates",
                overviewJson(run = runJson("rolled-back", "rolling-back", "\"unhealthy\"", "\"2026-12-18T10:04:00.000Z\"")),
            )

            val loaded = assertIs<LoadState.Content<UpdatesOverview>>(repository.overview.first { it !is LoadState.Loading }).data

            assertEquals(
                overview(
                    run =
                        downloading.copy(
                            state = UpdateRunState.RolledBack,
                            step = UpdateRunStep.RollingBack,
                            reason = UpdateRunReason.Unhealthy,
                            finishedAt = Instant.parse("2026-12-18T10:04:00Z"),
                        ),
                ),
                loaded,
            )
        }

    @Test
    fun loadsAGitModeOverview() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/updates",
                overviewJson().replace(
                    "\"repository\":\"family-apps/nothomealone\",",
                    """"repository":"family-apps/nothomealone","source":"git",
                       "git":{"repository":"https://github.com/anna/nothomealone.git","branch":"shopping-mode",
                              "latestCommit":"0123abc","latestVersion":"1.4.0-dev+0123abc","checkedAt":null,
                              "failure":"no access","buildWarning":null,"branches":["main","shopping-mode"],
                              "allowedBranches":"shopping-*",
                              "returnedToMain":{"branch":"shopping-list","at":"2026-12-18T08:00:00.000Z"}},""",
                ),
            )

            val loaded = assertIs<LoadState.Content<UpdatesOverview>>(repository.overview.first { it !is LoadState.Loading }).data

            assertEquals(UpdateSource.Git, loaded.source)
            assertEquals(
                GitSource(
                    repository = "https://github.com/anna/nothomealone.git",
                    branch = "shopping-mode",
                    latestCommit = "0123abc",
                    latestVersion = "1.4.0-dev+0123abc",
                    checkedAt = null,
                    failure = "no access",
                    buildWarning = null,
                    branches = listOf("main", "shopping-mode"),
                    allowedBranches = "shopping-*",
                    returnedToMain = ReturnedToMain("shopping-list", Instant.parse("2026-12-18T08:00:00Z")),
                ),
                loaded.git,
            )
        }

    @Test
    fun aReasonThisAppDoesNotKnowReadsAsUnknown() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates", overviewJson(run = runJson("failed", "checking", "\"from-the-future\"")))

            val loaded = assertIs<LoadState.Content<UpdatesOverview>>(repository.overview.first { it !is LoadState.Loading }).data

            assertEquals(UpdateRunReason.Unknown, loaded.run?.reason)
        }

    @Test
    fun checkingNowPutsTheNewOverviewInPlace() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates", overviewJson())
            answer("POST /api/v1/updates/check", overviewJson(failure = "\"rate-limited\""))

            repository.overview.test {
                skipItems(2)
                val checked = repository.checkNow()

                assertEquals(overview(failure = ReleaseCheckFailure.RateLimited), checked)
                assertEquals(checked, assertIs<LoadState.Content<UpdatesOverview>>(awaitItem()).data)
            }
            assertEquals(listOf("GET /api/v1/updates", "POST /api/v1/updates/check"), seen())
        }

    @Test
    fun checkingTooOftenSaysWhenToTryAgain() =
        runTest {
            val repository = repository()
            answer("POST /api/v1/updates/check", UpdateProblems.RATE_LIMITED, HttpStatusCode.TooManyRequests)

            val refused = assertFailsWith<ApiProblemException> { repository.checkNow() }

            assertEquals(UpdateProblems.RATE_LIMITED, refused.problem.type)
        }

    @Test
    fun installingNeedsARecentSignInAndIsMadeAgainOnceConfirmed() =
        runTest {
            val repository = repository()
            confirmNeeded = true
            answer("POST /api/v1/updates/install", updatesJson(runJson("running", "downloading")), HttpStatusCode.Accepted)

            val result = async { repository.install("1.4.0") }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done(downloading), result.await())
            assertEquals(
                listOf(
                    "POST /api/v1/updates/install",
                    "GET /api/v1/account/sign-in-methods",
                    "POST /api/v1/session/confirm",
                    "POST /api/v1/updates/install",
                ),
                seen(),
            )
            assertEquals(
                Json.parseToJsonElement("""{"version":"1.4.0"}"""),
                Json.parseToJsonElement(fixture.requests.last().body),
            )
            assertEquals(listOf(AdminWebPaths.UPDATES), webPaths)
        }

    @Test
    fun aRefusedInstallLoadsTheOverviewAgain() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates", overviewJson())
            answer("POST /api/v1/updates/install", UpdateProblems.UPDATE_IN_PROGRESS, HttpStatusCode.Conflict)

            repository.overview.test {
                skipItems(2)
                val refused = assertFailsWith<ApiProblemException> { repository.install("1.4.0") }

                assertEquals(UpdateProblems.UPDATE_IN_PROGRESS, refused.problem.type)
                runCurrent()
                // The reload's request goes out on the mock engine's own thread.
                withContext(Dispatchers.Default) { withTimeout(5.seconds) { while (seen().size < 3) delay(10) } }
                assertEquals(listOf("GET /api/v1/updates", "POST /api/v1/updates/install", "GET /api/v1/updates"), seen())
                cancelAndIgnoreRemainingEvents()
            }
        }

    @Test
    fun switchingTheBranchPutsTheNewOverviewInPlace() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates", overviewJson())
            answer("POST /api/v1/updates/branch", overviewJson(latest = "1.5.0"))

            repository.overview.test {
                skipItems(2)
                val switched = repository.switchBranch("widgets")

                val overview = assertIs<RecentSignInResult.Done<UpdatesOverview>>(switched).value
                assertEquals("1.5.0", overview.latest?.version)
                assertEquals(overview, assertIs<LoadState.Content<UpdatesOverview>>(awaitItem()).data)
            }
            assertEquals(Json.parseToJsonElement("""{"branch":"widgets"}"""), Json.parseToJsonElement(fixture.requests.last().body))
            assertEquals(listOf(AdminWebPaths.UPDATES), webPaths)
        }

    @Test
    fun readsTheRun() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates/run", updatesJson(runJson("running", "restarting")))

            assertEquals(downloading.copy(step = UpdateRunStep.Restarting), repository.run())

            answer("GET /api/v1/updates/run", updatesJson("null"))
            assertNull(repository.run())
        }

    @Test
    fun includingBetasIsSavedAndLoadsTheOverviewAgain() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/updates/settings", """{"includeBetas":false}""")
            answer("PUT /api/v1/updates/settings", """{"includeBetas":true}""")

            repository.includeBetas.filterIsInstance<LoadState.Content<Boolean>>().map { it.data }.test {
                assertEquals(false, awaitItem())
                repository.setIncludeBetas(true)
                assertEquals(true, awaitItem())
                cancelAndIgnoreRemainingEvents()
            }
        }

    private companion object {
        const val PASSWORD = "correct horse"

        const val PASSWORD_ONLY =
            """{"methods":[{"kind":"password"}],"secondFactors":[],"recoveryCodesLeft":0,
               "secondFactorRequired":false,"secondStepRequired":false}"""
    }
}
