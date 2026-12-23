package com.nothomealone.settings.updates

import com.nothomealone.settings.InstallMethod

/** What the screen is about: a run going on or ended, or what can be done now. */
internal sealed interface UpdatesPage {
    /** The run goes on, at [step]: while the server is away it restarts, or puts the version before back. */
    data class Working(
        val run: UpdateRun,
        val step: UpdateRunStep,
    ) : UpdatesPage

    /** How the run followed here ended, until "Done". */
    data class Ended(
        val run: UpdateRun,
    ) : UpdatesPage

    /** The run stopped half-way, or the version before couldn't be put back: [UPDATE_RECOVER] finishes it. */
    data class Recovery(
        val run: UpdateRun,
    ) : UpdatesPage

    /** Following the run stopped: the server stayed away, or refused for [cause]. */
    data class NotFollowed(
        val cause: Exception?,
    ) : UpdatesPage

    /** Nothing runs. */
    data class Resting(
        val offer: UpdateOffer,
        val way: UpdateWay,
    ) : UpdatesPage
}

/** What is out, next to what runs. */
internal enum class UpdateOffer { Newer, UpToDate, OlderLatest, DevelopmentBuild, NoneFound }

/** How this install is updated: from [Settings], or why not. */
internal enum class UpdateWay { Settings, PullImage, SwitchedOff, ChecksOff, Unsupported }

internal fun UpdatesUiState.page(overview: UpdatesOverview): UpdatesPage {
    val run = overview.run
    return when (card) {
        is UpdateCard.Progress -> {
            val restarting = card.serverAway && card.run.step != UpdateRunStep.RollingBack
            UpdatesPage.Working(card.run, if (restarting) UpdateRunStep.Restarting else card.run.step)
        }

        is UpdateCard.Result -> {
            val stuck = card.run.state == UpdateRunState.Interrupted || card.run.reason == UpdateRunReason.RollbackFailed
            if (stuck) UpdatesPage.Recovery(card.run) else UpdatesPage.Ended(card.run)
        }

        UpdateCard.Lost -> {
            UpdatesPage.NotFollowed(cause = null)
        }

        is UpdateCard.FollowFailed -> {
            UpdatesPage.NotFollowed(card.cause)
        }

        null -> {
            val way = overview.way()
            if (run?.state == UpdateRunState.Interrupted && way != UpdateWay.PullImage) {
                UpdatesPage.Recovery(run)
            } else {
                UpdatesPage.Resting(overview.offer(), way)
            }
        }
    }
}

/** The branch a test instance updates from; null for one that updates from releases. */
internal val UpdatesOverview.gitSource: GitSource? get() = git?.takeIf { source == UpdateSource.Git }

internal fun UpdatesOverview.offer(): UpdateOffer {
    val git = gitSource
    return when {
        git != null && (git.latestCommit == null || (newer && git.latestVersion == null)) -> UpdateOffer.NoneFound

        git != null -> if (newer) UpdateOffer.Newer else UpdateOffer.UpToDate

        latest != null && newer -> UpdateOffer.Newer

        // It is offered no releases, so nothing says it is up to date.
        running.branch != null -> UpdateOffer.DevelopmentBuild

        latest == null -> UpdateOffer.NoneFound

        older -> UpdateOffer.OlderLatest

        else -> UpdateOffer.UpToDate
    }
}

internal fun UpdatesOverview.way(): UpdateWay =
    when {
        installMethod == InstallMethod.Container && gitSource == null -> UpdateWay.PullImage
        availability == UpdateAvailability.Available -> UpdateWay.Settings
        availability == UpdateAvailability.SwitchedOff -> UpdateWay.SwitchedOff
        availability == UpdateAvailability.ChecksOff -> UpdateWay.ChecksOff
        else -> UpdateWay.Unsupported
    }
