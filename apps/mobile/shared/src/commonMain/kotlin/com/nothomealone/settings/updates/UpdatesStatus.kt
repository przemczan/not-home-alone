package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_checking_for_updates
import com.nothomealone.resources.common_settings_updates_interrupted_title
import com.nothomealone.resources.common_settings_updates_mobile_check_failed
import com.nothomealone.resources.common_settings_updates_mobile_checked
import com.nothomealone.resources.common_settings_updates_mobile_getting
import com.nothomealone.resources.common_settings_updates_mobile_last_did_not_work
import com.nothomealone.resources.common_settings_updates_mobile_not_answering
import com.nothomealone.resources.common_settings_updates_mobile_not_checked
import com.nothomealone.resources.common_settings_updates_mobile_not_followed
import com.nothomealone.resources.common_settings_updates_mobile_runs
import com.nothomealone.resources.common_settings_updates_mobile_switching
import com.nothomealone.resources.common_settings_updates_mobile_updated
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.momentText
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.loadedStatus
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The status line. A run says how it goes even offline, as its server restarts. */
@Composable
internal fun updatesStatus(
    uiState: UpdatesUiState,
    page: UpdatesPage?,
    clock: PhoneClock,
): ScreenStatus =
    when (page) {
        is UpdatesPage.Working -> {
            ScreenStatus(stringResource(stepText(page.step)), StatusDot.Live)
        }

        is UpdatesPage.Recovery -> {
            ScreenStatus(stringResource(recoveryTitle(page.run)), StatusDot.Warning)
        }

        is UpdatesPage.NotFollowed -> {
            ScreenStatus(stringResource(notFollowedTitle(page)), StatusDot.Warning)
        }

        else -> {
            loadedStatus(uiState.overview, uiState.offline, clock.zone, Res.string.common_settings_updates_mobile_getting) { overview ->
                if (page is UpdatesPage.Resting) restingStatus(uiState, overview, page, clock) else endedStatus(page, clock)
            }
        }
    }

@Composable
private fun endedStatus(
    page: UpdatesPage?,
    clock: PhoneClock,
): ScreenStatus {
    val run = (page as? UpdatesPage.Ended)?.run
    return if (run?.state == UpdateRunState.Succeeded) {
        ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_updated, momentText(run.finishedAt ?: run.startedAt, clock)))
    } else {
        ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_last_did_not_work), StatusDot.Warning)
    }
}

@Composable
private fun restingStatus(
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    page: UpdatesPage.Resting,
    clock: PhoneClock,
): ScreenStatus {
    val git = overview.gitSource
    val checkedAt = if (git != null) git.checkedAt else overview.check.lastCheckedAt
    val checkFailed = if (git != null) git.failure != null else overview.check.lastFailedAt != null
    return when {
        uiState.checking -> {
            ScreenStatus(stringResource(Res.string.accounts_settings_mobile_checking_for_updates), StatusDot.Live)
        }

        uiState.switchingTo != null -> {
            ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_switching, uiState.switchingTo), StatusDot.Live)
        }

        checkFailed -> {
            ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_check_failed), StatusDot.Warning)
        }

        page.offer == UpdateOffer.Newer -> {
            ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_runs, overview.running.version))
        }

        checkedAt != null -> {
            ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_checked, momentText(checkedAt, clock)))
        }

        else -> {
            ScreenStatus(stringResource(Res.string.common_settings_updates_mobile_not_checked))
        }
    }
}

internal fun notFollowedTitle(page: UpdatesPage.NotFollowed): StringResource =
    if (page.cause ==
        null
    ) {
        Res.string.common_settings_updates_mobile_not_answering
    } else {
        Res.string.common_settings_updates_mobile_not_followed
    }

private fun recoveryTitle(run: UpdateRun): StringResource =
    if (run.state == UpdateRunState.Interrupted) {
        Res.string.common_settings_updates_interrupted_title
    } else {
        Res.string.common_settings_updates_mobile_last_did_not_work
    }
