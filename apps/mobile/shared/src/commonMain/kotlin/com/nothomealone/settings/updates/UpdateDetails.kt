package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_updates_mobile_came_with
import com.nothomealone.resources.common_settings_updates_mobile_from_to
import com.nothomealone.resources.common_settings_updates_release_branch
import com.nothomealone.resources.common_settings_updates_release_commit
import com.nothomealone.resources.common_settings_updates_release_last_update
import com.nothomealone.resources.common_settings_updates_release_no_update_yet
import com.nothomealone.resources.common_settings_updates_release_notes
import com.nothomealone.resources.ic_file_code
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_package
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.momentText
import com.nothomealone.ui.components.SettingRow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** One thing about the updates, in the list, or in the options while a newer release has the list. */
internal class UpdateDetail(
    val text: String,
    val icon: DrawableResource,
    val supporting: String,
    val opensWeb: Boolean = false,
    /** Null for one that only says something. */
    val onOpen: (() -> Unit)? = null,
)

@Composable
internal fun DetailSetting(detail: UpdateDetail) =
    SettingRow(
        text = detail.text,
        icon = detail.icon,
        supporting = detail.supporting,
        opensWeb = detail.opensWeb,
        onClick = detail.onOpen,
    )

/** The latest release's notes, how the last update went, and the build that runs. */
@Composable
internal fun updateDetails(
    overview: UpdatesOverview,
    clock: PhoneClock,
    onOpenLink: (String) -> Unit,
    onOpen: (OpenedUpdates) -> Unit,
): List<UpdateDetail> =
    listOfNotNull(
        overview.latest?.let { latest ->
            UpdateDetail(
                text = stringResource(Res.string.common_settings_updates_release_notes),
                icon = Res.drawable.ic_file_text,
                supporting = stringResource(Res.string.common_settings_updates_mobile_came_with, latest.version),
                onOpen = { onOpen(OpenedUpdates.Notes) },
            )
        },
        lastUpdateDetail(overview.run, clock, onOpen),
        overview.running.branch?.let { branch ->
            UpdateDetail(
                text = stringResource(Res.string.common_settings_updates_release_branch),
                icon = Res.drawable.ic_file_code,
                supporting = branch,
            )
        },
        overview.running.commit?.let { commit ->
            commitDetail(stringResource(Res.string.common_settings_updates_release_commit), commit, overview.repository, onOpenLink)
        },
    )

/** Opens why, when the last update didn't work. */
@Composable
internal fun lastUpdateDetail(
    run: UpdateRun?,
    clock: PhoneClock,
    onOpen: (OpenedUpdates) -> Unit,
): UpdateDetail =
    UpdateDetail(
        text = stringResource(Res.string.common_settings_updates_release_last_update),
        icon = Res.drawable.ic_history,
        supporting = run?.let { runText(it, clock) } ?: stringResource(Res.string.common_settings_updates_release_no_update_yet),
        onOpen = run?.reason?.let { { onOpen(OpenedUpdates.LastUpdate) } },
    )

/** "1.8.1 to 1.8.2 · Yesterday at 18:24", with how it ended unless it worked. */
@Composable
private fun runText(
    run: UpdateRun,
    clock: PhoneClock,
): String {
    val at = run.finishedAt ?: run.startedAt
    return listOfNotNull(
        stringResource(stateText(run.state)).takeIf { run.state != UpdateRunState.Succeeded },
        stringResource(Res.string.common_settings_updates_mobile_from_to, run.fromVersion, run.toVersion),
        momentText(at, clock),
    ).joinToString(" · ")
}

/** A build's commit, which opens on GitHub when its [repository] is there. */
internal fun commitDetail(
    text: String,
    commit: String,
    repository: String?,
    onOpenLink: (String) -> Unit,
    supporting: String = shortCommit(commit),
): UpdateDetail =
    UpdateDetail(
        text = text,
        icon = Res.drawable.ic_package,
        supporting = supporting,
        opensWeb = true,
        onOpen = repository?.let { { onOpenLink(commitUrl(it, commit)) } },
    )
