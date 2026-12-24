package com.nothomealone.settings.updates

import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.InstallMethod
import com.nothomealone.settings.PhoneClock
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/** The Nowaks' server on 18 December 2026 in Warsaw: 1.6.0 runs, 1.7.0 is out. */
object UpdatesStates {
    val timeZone = TimeZone.of("Europe/Warsaw")
    internal val clock = PhoneClock(timeZone, LocalDate(2026, 12, 18))
    val loadedAt = Instant.parse("2026-12-18T09:00:00Z")

    val latest =
        Release(
            version = "1.7.0",
            url = "https://github.com/nothomealone/nothomealone/releases/tag/v1.7.0",
            notes = "Shopping mode keeps the screen on.\nBackups copy to a second disk.",
            publishedAt = Instant.parse("2026-12-17T12:00:00Z"),
        )

    /** The update of 2 November, from 1.5.2 to 1.6.0. */
    val lastUpdate =
        UpdateRun(
            requestId = "r-1",
            fromVersion = "1.5.2",
            toVersion = "1.6.0",
            state = UpdateRunState.Succeeded,
            step = UpdateRunStep.Restarting,
            reason = null,
            startedAt = Instant.parse("2026-11-02T20:10:00Z"),
            finishedAt = Instant.parse("2026-11-02T20:14:00Z"),
        )

    /** Installing 1.7.0, at [step]. */
    fun running(step: UpdateRunStep = UpdateRunStep.BackingUp) =
        UpdateRun(
            requestId = "r-2",
            fromVersion = "1.6.0",
            toVersion = "1.7.0",
            state = UpdateRunState.Running,
            step = step,
            reason = null,
            startedAt = Instant.parse("2026-12-18T09:01:00Z"),
            finishedAt = null,
        )

    /** How installing 1.7.0 ended. */
    fun ended(
        state: UpdateRunState,
        reason: UpdateRunReason? = null,
        step: UpdateRunStep = UpdateRunStep.Restarting,
    ) = running(step).copy(state = state, reason = reason, finishedAt = Instant.parse("2026-12-18T09:06:00Z"))

    val succeeded = ended(UpdateRunState.Succeeded)
    val rolledBack = ended(UpdateRunState.RolledBack, UpdateRunReason.StartFailed, UpdateRunStep.RollingBack)
    val interruptedRun = ended(UpdateRunState.Interrupted, UpdateRunReason.Interrupted, UpdateRunStep.Installing)

    /** The install script runs the server, and 1.7.0 is out. */
    val newer =
        UpdatesOverview(
            installMethod = InstallMethod.Script,
            running = RunningRelease("1.6.0", Architecture.X64),
            repository = "nothomealone/nothomealone",
            check =
                ReleaseCheck(
                    enabled = true,
                    lastCheckedAt = Instant.parse("2026-12-18T08:12:00Z"),
                    lastFailedAt = null,
                    failure = null,
                ),
            latest = latest,
            newer = true,
            sameTrack = true,
            availability = UpdateAvailability.Available,
            run = lastUpdate,
        )

    /** A container, which updates by pulling the image. */
    val container = newer.copy(installMethod = InstallMethod.Container, repository = null)

    /** The update to 1.7.0 stopped half-way. */
    val interrupted = newer.copy(run = interruptedRun)

    val switchedOff = newer.copy(availability = UpdateAvailability.SwitchedOff)
    val checksOff =
        newer.copy(
            availability = UpdateAvailability.ChecksOff,
            check = newer.check.copy(enabled = false),
            latest = null,
            newer = false,
        )
    val unsupported = newer.copy(availability = UpdateAvailability.Unsupported)
    val upToDate = newer.copy(running = RunningRelease("1.7.0", Architecture.X64), newer = false)
    val olderLatest = newer.copy(running = RunningRelease("1.8.0-beta.1", Architecture.X64), newer = false, older = true)
    val noRelease = newer.copy(latest = null, newer = false, check = newer.check.copy(lastCheckedAt = null))

    /** A test instance in git mode: a build of `shopping-mode` runs, and the branch has a new commit, whose build warned. */
    val gitNewCommit =
        newer.copy(
            running = RunningRelease("1.7.0-dev+1111111", Architecture.X64, commit = "1".repeat(40), branch = "shopping-mode"),
            source = UpdateSource.Git,
            git =
                GitSource(
                    repository = "git@github.com:anna/nothomealone.git",
                    branch = "shopping-mode",
                    latestCommit = "0123abc" + "0".repeat(33),
                    latestVersion = "1.7.0-dev+0123abc",
                    checkedAt = Instant.parse("2026-12-18T08:30:00Z"),
                    failure = null,
                    buildWarning = "the ffmpeg recipe differs from the running release's",
                ),
            latest = null,
        )

    /** The same test instance, which may switch to main and two other branches. */
    val gitBranches =
        gitNewCommit.copy(
            git = gitNewCommit.git?.copy(branches = listOf("calendar-sync", "main", "shopping-mode", "widgets")),
        )

    /** A test instance back on main, as `shopping-mode` was deleted on the remote once merged. */
    val gitReturnedToMain =
        gitNewCommit.copy(
            git =
                gitNewCommit.git?.copy(
                    branch = "main",
                    branches = listOf("main", "widgets"),
                    returnedToMain = ReturnedToMain("shopping-mode", Instant.parse("2026-12-18T08:30:00Z")),
                    buildWarning = null,
                ),
        )

    fun <T> content(data: T): LoadState<T> = LoadState.Content(data, loadedAt)

    fun loaded(
        overview: UpdatesOverview = newer,
        card: UpdateCard? = null,
        checking: Boolean = false,
        checkError: CheckNowError? = null,
        installError: InstallError? = null,
        switchError: SwitchBranchError? = null,
        offline: Boolean = false,
    ) = UpdatesUiState(
        overview = content(overview),
        checking = checking,
        checkError = checkError,
        installError = installError,
        switchError = switchError,
        includeBetas = false,
        offline = offline,
        card = card,
    )

    fun problem(
        type: String,
        status: Int = 409,
        headers: Headers = Headers.Empty,
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = status), headers)
}

/**
 * Confirm it's you as the app's [com.nothomealone.shell.confirm.RecentSignIn] runs it: a write the server refuses
 * for want of a recent sign-in waits for Anna to [confirm], then is made once more by itself.
 */
class FakeRecentSignIn : RecentSignInRunner {
    /** Whether Anna's sign-in is recent; until then, the server refuses the write. */
    var recent = true
    var asked = 0
        private set
    private var answer = CompletableDeferred<Unit>()

    fun confirm() {
        recent = true
        answer.complete(Unit)
    }

    override suspend fun <T> run(
        webPath: String,
        act: ConfirmedAct?,
        write: suspend () -> T,
    ): RecentSignInResult<T> {
        check(webPath == AdminWebPaths.UPDATES)
        if (recent) return RecentSignInResult.Done(write())
        try {
            write()
        } catch (problem: ApiProblemException) {
            if (problem.problem.type != ProblemTypes.RECENT_SIGN_IN_REQUIRED) throw problem
        }
        asked++
        answer.await()
        return RecentSignInResult.Done(write())
    }

    /** The server's answer to the write while the sign-in isn't recent. */
    fun refuseUnlessRecent() {
        if (!recent) throw UpdatesStates.problem(ProblemTypes.RECENT_SIGN_IN_REQUIRED, status = 403)
    }
}

/**
 * [UpdatesRepository] in memory: Check now answers [checkAnswer] or fails with [checkFailure]; Install update answers
 * [installAnswer] or fails with [installFailure], through [recentSignIn]; the run answers [runAnswers] in turn, the
 * last again and again, each throwing to say the server is away or refuses.
 */
class FakeUpdatesRepository(
    overview: UpdatesOverview = UpdatesStates.newer,
    val recentSignIn: FakeRecentSignIn = FakeRecentSignIn(),
) : UpdatesRepository {
    val overviewState = MutableStateFlow<LoadState<UpdatesOverview>>(UpdatesStates.content(overview))
    val calls = mutableListOf<String>()
    val betasState = MutableStateFlow<LoadState<Boolean>>(UpdatesStates.content(false))
    var betasFailure: Exception? = null

    /** What saving the betas waits for; null saves at once. */
    var betasAnswer: CompletableDeferred<Unit>? = null
    var checkAnswer: UpdatesOverview = overview
    var checkFailure: Exception? = null
    var installAnswer: UpdateRun? = UpdatesStates.running(UpdateRunStep.Downloading)
    var installFailure: Exception? = null
    val runAnswers = ArrayDeque<() -> UpdateRun?>()

    override val overview: Flow<LoadState<UpdatesOverview>> = overviewState
    override val includeBetas: Flow<LoadState<Boolean>> = betasState

    override suspend fun setIncludeBetas(include: Boolean) {
        calls += "betas $include"
        betasAnswer?.await()
        betasFailure?.let { throw it }
        betasState.value = UpdatesStates.content(include)
    }

    override suspend fun refresh() {
        calls += "refresh"
    }

    override suspend fun checkNow(): UpdatesOverview {
        calls += "check now"
        checkFailure?.let { throw it }
        overviewState.value = UpdatesStates.content(checkAnswer)
        return checkAnswer
    }

    override suspend fun install(version: String): RecentSignInResult<UpdateRun?> =
        recentSignIn.run(AdminWebPaths.UPDATES) {
            calls += "install $version"
            recentSignIn.refuseUnlessRecent()
            installFailure?.let { throw it }
            installAnswer
        }

    override suspend fun switchBranch(branch: String): RecentSignInResult<UpdatesOverview> =
        recentSignIn.run(AdminWebPaths.UPDATES) {
            calls += "switch $branch"
            recentSignIn.refuseUnlessRecent()
            checkAnswer
        }

    override suspend fun run(): UpdateRun? {
        calls += "run"
        val answer = if (runAnswers.size > 1) runAnswers.removeFirst() else runAnswers.firstOrNull() ?: { null }
        return answer()
    }

    /** How many times the run was asked for. */
    val polls: Int get() = calls.count { it == "run" }
}
