package com.nothomealone.settings.updates

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.server
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Instant
import kotlin.time.TimeSource

/**
 * Settings › Updates (designs 15.2–15.7), as the web's apps/web/src/surfaces/settings/updates-settings-page.tsx:
 * the release running and the latest, Check now, and the Update card, which installs the latest release through
 * Confirm it's you, follows the run it starts (15.3) and shows how it ended (15.4) until "Done".
 *
 * A run is followed only while the screen collects [followRuns], which [UpdatesScreen] does while it is started:
 * leaving the screen, or the app, stops asking the server; coming back follows the run anew from where it is. Once a
 * followed run ends, every cached query loads again, as the server may run another release, and the version check
 * asks the server's API versions again, which may bring up design 12.3.
 */
class UpdatesViewModel(
    private val repository: UpdatesRepository,
    private val queryCache: QueryCache,
    private val versionGate: VersionGate,
    private val session: StateFlow<SessionState>,
    timeSource: TimeSource = TimeSource.Monotonic,
    private val clock: Clock = Clock.System,
) : ViewModel() {
    private val follower = UpdateRunFollower(repository::run, timeSource)
    private val local = MutableStateFlow(LocalState())

    /** Non-null while a run is to be followed; each new number follows anew, as Install update and "Try again" do. */
    private val following = MutableStateFlow<Int?>(null)

    /** Install update's answer, which the next following starts from once. */
    private var installAnswer: UpdateRun? = null

    /** The last run followed to its end here, which a stale overview mustn't follow again. */
    private var finishedRequestId: String? = null

    val uiState: StateFlow<UpdatesUiState> =
        combine(repository.overview, local) { overview, local ->
            val run = (overview as? LoadState.Content)?.data?.run
            val follow = local.follow
            // The overview from before a run followed here ended still shows it running until it loads again.
            val running = run?.takeIf { it.state == UpdateRunState.Running && it.requestId != finishedRequestId }
            UpdatesUiState(
                // The server restarting fails the overview's loads too; the run's own card says so instead.
                overview =
                    if (follow is UpdateRunFollowState.Following &&
                        overview is LoadState.Content
                    ) {
                        overview.copy(staleError = null)
                    } else {
                        overview
                    },
                checking = local.checking,
                checkError = local.checkError,
                installing = local.installing,
                installError = local.installError,
                card =
                    when {
                        local.result != null -> UpdateCard.Result(local.result)
                        follow is UpdateRunFollowState.Following -> (follow.run ?: run)?.let { UpdateCard.Progress(it, follow.serverAway) }
                        follow == UpdateRunFollowState.Lost -> UpdateCard.Lost
                        follow is UpdateRunFollowState.Failed -> UpdateCard.FollowFailed(follow.cause)
                        running != null -> UpdateCard.Progress(running, serverAway = false)
                        else -> null
                    },
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), UpdatesUiState())

    /** Pull to refresh, "Try again" and coming back to the screen. */
    suspend fun refresh() = repository.refresh()

    /**
     * Follows the run while the caller collects this: Install update's run, a run the overview shows going (as when
     * the screen opens on one, or one was started on the web), and again after "Try again". Never returns.
     */
    suspend fun followRuns(): Unit =
        coroutineScope {
            launch { followRunsTheOverviewShows() }
            following.collectLatest { attempt ->
                if (attempt == null) return@collectLatest
                val initial = installAnswer.also { installAnswer = null }
                follower.follow(initial).collect(::onFollowed)
            }
        }

    private suspend fun followRunsTheOverviewShows() {
        repository.overview.collect { state ->
            val run = (state as? LoadState.Content)?.data?.run ?: return@collect
            val idle = following.value == null && local.value.result == null
            if (run.state == UpdateRunState.Running && idle && run.requestId != finishedRequestId) followAnew()
        }
    }

    private fun onFollowed(state: UpdateRunFollowState) {
        if (state !is UpdateRunFollowState.Finished) {
            local.update { it.copy(follow = state) }
            return
        }
        finishedRequestId = state.run?.requestId
        local.update { it.copy(follow = null, result = state.run) }
        // Outside the screen's following, so it is done even if the admin leaves meanwhile.
        viewModelScope.launch { afterTheRun() }
        following.value = null
    }

    /** Another release may run now: every screen's data loads again, and the server's API versions are checked. */
    private suspend fun afterTheRun() {
        queryCache.invalidateAll()
        session.value.server?.let { versionGate.check(it) }
    }

    private fun followAnew() {
        local.update { it.copy(follow = null) }
        following.update { (it ?: 0) + 1 }
    }

    /** "Check now": asks GitHub for the latest release; the Release card then shows it. */
    fun checkNow() {
        if (local.value.checking) return
        local.update { it.copy(checking = true, checkError = null) }
        viewModelScope.launch {
            try {
                repository.checkNow()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(checkError = exception.toCheckNowError(clock.now())) }
            } finally {
                local.update { it.copy(checking = false) }
            }
        }
    }

    /**
     * "Install update": installs the latest release, or in git mode the branch's latest commit, after Confirm it's you
     * if the server asks for it, then follows it.
     */
    fun install() {
        val overview = (uiState.value.overview as? LoadState.Content)?.data ?: return
        val version =
            when (overview.source) {
                UpdateSource.Release -> overview.latest?.version
                UpdateSource.Git -> overview.git?.latestVersion
            } ?: return
        if (local.value.installing) return
        local.update { it.copy(installing = true, installError = null) }
        viewModelScope.launch {
            try {
                when (val result = repository.install(version)) {
                    is RecentSignInResult.Done -> {
                        installAnswer = result.value
                        finishedRequestId = null
                        local.update { state ->
                            state.copy(result = null, follow = result.value?.let { UpdateRunFollowState.Following(it, serverAway = false) })
                        }
                        following.update { (it ?: 0) + 1 }
                    }

                    // The card stays as it was; back from the web, the overview loads again.
                    RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(installError = exception.toInstallError()) }
            } finally {
                local.update { it.copy(installing = false) }
            }
        }
    }

    /** "Try again" once following failed or the server stayed away: follows the run anew. */
    fun followAgain() = followAnew()

    /** "Done" under a run's result: the Update card shows what can be done now. */
    fun done() {
        local.update { it.copy(result = null) }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class LocalState(
    val checking: Boolean = false,
    val checkError: CheckNowError? = null,
    val installing: Boolean = false,
    val installError: InstallError? = null,
    /** How the run followed now stands; null while none is followed. */
    val follow: UpdateRunFollowState? = null,
    /** The run that ended while followed here, shown until "Done". */
    val result: UpdateRun? = null,
)

private fun Exception.toCheckNowError(now: Instant): CheckNowError =
    when ((this as? ApiProblemException)?.problem?.type) {
        UpdateProblems.RATE_LIMITED -> CheckNowError.RateLimited(retryAt(this, now))
        UpdateProblems.RELEASE_CHECK_OFF -> CheckNowError.ChecksOff
        else -> CheckNowError.Other(this)
    }

private fun Exception.toInstallError(): InstallError =
    when ((this as? ApiProblemException)?.problem?.type) {
        UpdateProblems.UPDATE_IN_PROGRESS -> InstallError.InProgress
        UpdateProblems.UPDATE_NOT_NEWER -> InstallError.NotNewer
        UpdateProblems.UPDATE_NOT_LATEST -> InstallError.NotLatest
        UpdateProblems.UPDATE_SAME_COMMIT -> InstallError.SameCommit
        UpdateProblems.UPDATES_UNAVAILABLE -> InstallError.Unavailable
        else -> InstallError.Other(this)
    }

data class UpdatesUiState(
    val overview: LoadState<UpdatesOverview> = LoadState.Loading,
    /** "Check now" is asking GitHub. */
    val checking: Boolean = false,
    /** Why the last "Check now" failed, shown under the Release card until the next try. */
    val checkError: CheckNowError? = null,
    /** "Install update" is starting the run. */
    val installing: Boolean = false,
    /** Why the last "Install update" was refused, shown above the button. */
    val installError: InstallError? = null,
    /** What the Update card shows of a run; null while it shows what can be done (15.2, 15.6, 15.7). */
    val card: UpdateCard? = null,
)

/** The Update card while a run is followed or once it ended. */
sealed interface UpdateCard {
    /** 15.3: the run goes on; while [serverAway] the server restarts, or puts the version before back. */
    data class Progress(
        val run: UpdateRun,
        val serverAway: Boolean,
    ) : UpdateCard

    /** 15.4: how the run ended, until "Done". */
    data class Result(
        val run: UpdateRun,
    ) : UpdateCard

    /** The server hasn't answered for 10 minutes: "Try again" follows anew. */
    data object Lost : UpdateCard

    /** The server refused to say how the run goes, or answered what the app can't read: "Try again" follows anew. */
    data class FollowFailed(
        val cause: Exception,
    ) : UpdateCard
}

/** Why "Check now" failed, as the web's alert says it. */
sealed interface CheckNowError {
    /** Asked too often: try again after [retryAt], or later when the server didn't say. */
    data class RateLimited(
        val retryAt: Instant?,
    ) : CheckNowError

    /** `UPDATE_CHECK=false`. */
    data object ChecksOff : CheckNowError

    /** The server refused otherwise, or couldn't be reached. */
    data class Other(
        val cause: Exception,
    ) : CheckNowError
}

/** Why "Install update" was refused, as the web's alert says it; the overview loads again meanwhile. */
sealed interface InstallError {
    data object InProgress : InstallError

    data object NotNewer : InstallError

    data object NotLatest : InstallError

    /** In git mode: the branch's latest commit is the one running. */
    data object SameCommit : InstallError

    data object Unavailable : InstallError

    data class Other(
        val cause: Exception,
    ) : InstallError
}
