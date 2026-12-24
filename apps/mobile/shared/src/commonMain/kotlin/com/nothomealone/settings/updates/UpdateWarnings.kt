package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_day_at_time
import com.nothomealone.resources.common_settings_updates_container_new_major
import com.nothomealone.resources.common_settings_updates_git_returned_to_main
import com.nothomealone.resources.common_settings_updates_git_setup_link
import com.nothomealone.resources.common_settings_updates_mobile_back_on_main
import com.nothomealone.resources.common_settings_updates_mobile_betas_not_saved
import com.nothomealone.resources.common_settings_updates_mobile_branch_not_checked
import com.nothomealone.resources.common_settings_updates_mobile_build_warned
import com.nothomealone.resources.common_settings_updates_mobile_check_failed
import com.nothomealone.resources.common_settings_updates_mobile_new_major
import com.nothomealone.resources.common_settings_updates_mobile_not_checked_now
import com.nothomealone.resources.common_settings_updates_mobile_not_started
import com.nothomealone.resources.common_settings_updates_mobile_not_switched
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_triangle_alert
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayTitle
import com.nothomealone.settings.failureText
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.WarningRow
import org.jetbrains.compose.resources.stringResource

/** What didn't work just now, then what the last check and build found wrong. */
@Composable
internal fun UpdateWarnings(
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    clock: PhoneClock,
    onOpenLink: (String) -> Unit,
) {
    val git = overview.gitSource
    uiState.checkError?.let {
        Failed(stringResource(Res.string.common_settings_updates_mobile_not_checked_now), checkErrorText(it, clock.zone))
    }
    uiState.installError?.let {
        Failed(stringResource(Res.string.common_settings_updates_mobile_not_started), stringResource(installErrorText(it, git != null)))
    }
    uiState.switchError?.let {
        Failed(stringResource(Res.string.common_settings_updates_mobile_not_switched), switchErrorText(it))
    }
    uiState.betasError?.let {
        Failed(stringResource(Res.string.common_settings_updates_mobile_betas_not_saved), stringResource(failureText(it)))
    }
    if (git != null) {
        GitWarnings(git, overview.repository, onOpenLink)
        return
    }
    overview.check.lastFailedAt?.let { failedAt ->
        val reason = overview.check.failure?.let { stringResource(checkFailureText(it)) }
        val moment =
            stringResource(Res.string.accounts_settings_mobile_day_at_time, dayTitle(failedAt, clock), clockTime(failedAt, clock.zone))
        WarningRow(
            title = stringResource(Res.string.common_settings_updates_mobile_check_failed),
            text = listOfNotNull(reason, moment).joinToString("\n"),
            icon = Res.drawable.ic_triangle_alert,
        )
    }
    val latest = overview.latest
    if (overview.way() == UpdateWay.PullImage && overview.newer && !overview.sameTrack && latest != null) {
        WarningRow(
            title = stringResource(Res.string.common_settings_updates_mobile_new_major, latest.version),
            text = stringResource(Res.string.common_settings_updates_container_new_major, latest.version),
            icon = Res.drawable.ic_triangle_alert,
        )
    }
}

@Composable
private fun GitWarnings(
    git: GitSource,
    repository: String?,
    onOpenLink: (String) -> Unit,
) {
    git.returnedToMain?.let {
        WarningRow(
            title = stringResource(Res.string.common_settings_updates_mobile_back_on_main),
            text = stringResource(Res.string.common_settings_updates_git_returned_to_main, it.branch),
            icon = Res.drawable.ic_info,
        )
    }
    git.failure?.let { failure ->
        val setup = stringResource(Res.string.common_settings_updates_git_setup_link)
        WarningRow(
            title = stringResource(Res.string.common_settings_updates_mobile_branch_not_checked),
            text = if (repository == null) failure else "$failure\n$setup",
            icon = Res.drawable.ic_triangle_alert,
            opensWeb = true,
            onClick = repository?.let { { onOpenLink(gitSetupUrl(it)) } },
        )
    }
    git.buildWarning?.let {
        WarningRow(
            title = stringResource(Res.string.common_settings_updates_mobile_build_warned),
            text = it,
            icon = Res.drawable.ic_triangle_alert,
        )
    }
}

/** What the member just asked for and didn't get, read out as it appears. */
@Composable
private fun Failed(
    title: String,
    text: String,
) = WarningRow(
    title = title,
    text = text,
    icon = Res.drawable.ic_circle_alert,
    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
)
