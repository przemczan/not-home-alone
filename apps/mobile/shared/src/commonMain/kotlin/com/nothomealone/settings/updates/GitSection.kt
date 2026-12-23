package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_updates_git_latest_commit
import com.nothomealone.resources.common_settings_updates_git_switch_label
import com.nothomealone.resources.common_settings_updates_mobile_branch_hint
import com.nothomealone.resources.common_settings_updates_mobile_done
import com.nothomealone.resources.common_settings_updates_mobile_updates
import com.nothomealone.resources.common_settings_updates_release_branch
import com.nothomealone.resources.common_settings_updates_release_running
import com.nothomealone.resources.ic_file_code
import com.nothomealone.settings.PhoneClock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import org.jetbrains.compose.resources.stringResource

/** A test instance's branch, which opens the others to switch to, and its commits. */
@Composable
internal fun GitSection(
    git: GitSource,
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    clock: PhoneClock,
    onOpen: (OpenedUpdates) -> Unit,
) {
    // The commits are the branch's repository's, when it is on GitHub.
    val repository = githubRepository(git.repository)
    SectionTitle(stringResource(Res.string.common_settings_updates_mobile_updates))
    SettingRow(
        text = stringResource(Res.string.common_settings_updates_release_branch),
        icon = Res.drawable.ic_file_code,
        supporting = "${git.branch} · ${git.repository}",
        onClick =
            { onOpen(OpenedUpdates.Branches) }.takeIf {
                git.otherBranches.isNotEmpty() && uiState.switchingTo == null &&
                    !uiState.offline
            },
    )
    listOfNotNull(
        git.latestCommit?.let {
            commitDetail(stringResource(Res.string.common_settings_updates_git_latest_commit), it, repository, actions.onOpenLink)
        },
        overview.running.commit?.let { commit ->
            commitDetail(
                text = stringResource(Res.string.common_settings_updates_release_running),
                commit = commit,
                repository = repository,
                onOpenLink = actions.onOpenLink,
                // The build that runs may be of another branch than the one picked since.
                supporting = listOfNotNull(overview.running.branch, shortCommit(commit)).joinToString(" · "),
            )
        },
        lastUpdateDetail(overview.run, clock, onOpen),
    ).forEach { DetailSetting(it) }
}

/** The branches it may switch to; main is always one, even when the last check listed none. */
internal val GitSource.otherBranches: List<String> get() = (branches + MAIN_BRANCH).distinct().filter { it != branch }

/**
 * Picking a branch switches to it at once; nothing is installed by that, so the screen's "Update" makes way for a button
 * that only closes the panel.
 */
@Composable
internal fun branchesPanel(
    git: GitSource,
    onSwitch: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_settings_updates_git_switch_label)
    return DockPanel(
        key = OpenedUpdates.Branches,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.common_settings_updates_mobile_done),
                onClick = onClose,
                hasCross = false,
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.common_settings_updates_mobile_branch_hint))
        (listOf(git.branch) + git.otherBranches).forEach { branch ->
            PickRow(
                text = branch,
                picked = branch == git.branch,
                onPick = {
                    onClose()
                    if (branch != git.branch) onSwitch(branch)
                },
            )
        }
    }
}
