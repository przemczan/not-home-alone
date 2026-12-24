package com.nothomealone.settings.updates

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.retryAt
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.server
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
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
 * Settings › Updates, as the web's apps/web/src/surfaces/settings/updates-settings-page.tsx: the release running and the
 * latest, Check now, whether betas count, and installing the latest release through Confirm it's you, which follows the
 * run it starts and shows how it ended until "Done".
 *
 * A run is followed only while the screen collects [followRuns], which [UpdatesScreen] does while it is started:
 * leaving the screen, or the app, stops asking the server; coming back follows the run anew from where it is. Once a
 * followed run ends, every cached query loads again, as the server may run another release, and the version check
 * asks the server's API versions again, which may say a newer app is out.
 */
class UpdatesViewModel(
    private val repository: UpdatesRepository,
    private val queryCache: QueryCache,
    private val versionGate: VersionGate,
    private val session: StateFlow<SessionState>,
    offlineState: OfflineState,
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
        combine(repository.overview, local, repository.includeBetas, offlineState.offline) { overview, local, includeBetas, offline ->
            val run = (overview as? LoadState.Content)?.data?.run
            val follow = local.follow
            // The overview from before a run followed here ended still shows it running until it loads again.
            val running = run?.takeIf { it.state == UpdateRunState.Running && it.requestId != finishedRequestId }
            UpdatesUiState(
                // The server restarting fails the overview's loads too; the run itself says so instead.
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
                switchingTo = local.switchingTo,
                switchError = local.switchError,
                includeBetas = local.savingBetas ?: (includeBetas as? LoadState.Content)?.data,
                betasError = local.betasError,
                offline = offline != null,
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
            local.update { if (it.result != null && run.replaces(it.result)) it.copy(result = null) else it }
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

    /** "Check now": asks GitHub for the latest release; the screen then shows it. */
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
     * Installs the latest release, or in git mode the branch's latest commit, after Confirm it's you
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

                    // Nothing changes; back from the web, the overview loads again.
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

    /**
     * "Switch" or "Switch to main" in git mode: switches the branch updates build to [branch], after Confirm it's you
     * if the server asks for it; the overview it answers then shows the branch, and Update builds it.
     */
    fun switchBranch(branch: String) {
        if (local.value.switchingTo != null) return
        local.update { it.copy(switchingTo = branch, switchError = null) }
        viewModelScope.launch {
            try {
                // Done puts the new overview in place; cancelled, nothing changed.
                repository.switchBranch(branch)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(switchError = SwitchBranchError(branch, exception.toSwitchBranchReason())) }
            } finally {
                local.update { it.copy(switchingTo = null) }
            }
        }
    }

    /** "Include beta versions", shown at once and put back if it can't be saved; one changed while it saves is saved next. */
    fun setIncludeBetas(include: Boolean) {
        val saving = local.value.savingBetas != null
        local.update { it.copy(savingBetas = include, betasError = null) }
        if (saving) return
        viewModelScope.launch {
            try {
                var saved: Boolean? = null
                while (saved != local.value.savingBetas) {
                    saved = local.value.savingBetas?.also { repository.setIncludeBetas(it) }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(betasError = exception) }
            } finally {
                local.update { it.copy(savingBetas = null) }
            }
        }
    }

    /** "Try again" once following failed or the server stayed away: follows the run anew. */
    fun followAgain() = followAnew()

    /** "Done" under a run's result: the screen shows what can be done now. */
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
    val switchingTo: String? = null,
    val switchError: SwitchBranchError? = null,
    /** What "Include beta versions" is being set to; null while it isn't. */
    val savingBetas: Boolean? = null,
    val betasError: Exception? = null,
    /** How the run followed now stands; null while none is followed. */
    val follow: UpdateRunFollowState? = null,
    /** The run that ended while followed here, shown until "Done", or until the overview shows what came after it. */
    val result: UpdateRun? = null,
)

/** Whether the overview shows this run instead of how [ended] did: a later run, or the same one put right on the server. */
private fun UpdateRun.replaces(ended: UpdateRun): Boolean =
    if (requestId == ended.requestId) {
        // An overview from before it ended still shows it running.
        state != UpdateRunState.Running && (state != ended.state || reason != ended.reason)
    } else {
        startedAt > ended.startedAt
    }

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

private fun Exception.toSwitchBranchReason(): SwitchBranchReason {
    val problem = (this as? ApiProblemException)?.problem
    return when (problem?.type) {
        UpdateProblems.BRANCH_MIGRATIONS_MISSING -> SwitchBranchReason.MigrationsMissing
        UpdateProblems.BRANCH_SWITCH_FAILED -> SwitchBranchReason.Failed(problem.detail)
        UpdateProblems.UPDATE_IN_PROGRESS -> SwitchBranchReason.InProgress
        UpdateProblems.UPDATES_UNAVAILABLE -> SwitchBranchReason.Unavailable
        else -> SwitchBranchReason.Other(this)
    }
}

data class UpdatesUiState(
    val overview: LoadState<UpdatesOverview> = LoadState.Loading,
    /** "Check now" is asking GitHub. */
    val checking: Boolean = false,
    /** Why the last "Check now" failed, shown until the next try. */
    val checkError: CheckNowError? = null,
    /** The run is being started. */
    val installing: Boolean = false,
    /** Why the last install was refused, shown until the next try. */
    val installError: InstallError? = null,
    /** The branch a switch is going to, while the server switches; null otherwise. */
    val switchingTo: String? = null,
    /** Why the last switch of the branch was refused, shown until the next try. */
    val switchError: SwitchBranchError? = null,
    /** Whether beta versions count as releases; null while that isn't known, as from an older server. */
    val includeBetas: Boolean? = null,
    /** Why "Include beta versions" couldn't be saved, shown until the next try. */
    val betasError: Exception? = null,
    val offline: Boolean = false,
    /** The run followed or ended here; null while the screen shows what can be done. */
    val card: UpdateCard? = null,
)

/** What the screen is about while a run is followed or once it ended. */
sealed interface UpdateCard {
    /** The run goes on; while [serverAway] the server restarts, or puts the version before back. */
    data class Progress(
        val run: UpdateRun,
        val serverAway: Boolean,
    ) : UpdateCard

    /** How the run ended, until "Done". */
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

/** Why "Check now" failed. */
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

/** Why installing was refused; the overview loads again meanwhile. */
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

/** Why switching to [branch] was refused; the overview loads again meanwhile. */
data class SwitchBranchError(
    val branch: String,
    val reason: SwitchBranchReason,
)

sealed interface SwitchBranchReason {
    /** The branch lacks a migration the database ran; for main, the branch's migrations aren't merged yet. */
    data object MigrationsMissing : SwitchBranchReason

    /** The branch couldn't be fetched or isn't allowed, in the server's [detail] when it gave one. */
    data class Failed(
        val detail: String?,
    ) : SwitchBranchReason

    /** A run, a check or a build is going. */
    data object InProgress : SwitchBranchReason

    /** Not in git mode, or updates from Settings are off. */
    data object Unavailable : SwitchBranchReason

    data class Other(
        val cause: Exception,
    ) : SwitchBranchReason
}
