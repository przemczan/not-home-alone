package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_updates_check_button
import com.nothomealone.resources.common_settings_updates_git_button
import com.nothomealone.resources.common_settings_updates_mobile_checks_off
import com.nothomealone.resources.common_settings_updates_mobile_comes_back
import com.nothomealone.resources.common_settings_updates_mobile_done
import com.nothomealone.resources.common_settings_updates_mobile_getting
import com.nothomealone.resources.common_settings_updates_mobile_offline
import com.nothomealone.resources.common_settings_updates_mobile_offline_check
import com.nothomealone.resources.common_settings_updates_mobile_show_command
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.mobile_app_updates_install
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.Copying
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockCopyCommandRow
import com.nothomealone.ui.components.DockGettingRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.TryAgainRow
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The dock's row: the one thing to do about [page], or what the member can do while the server works. It stays under the
 * options, so what it starts closes them ([onCloseAll]): the page behind them says how it goes.
 */
@Composable
internal fun UpdatesDockRow(
    uiState: UpdatesUiState,
    page: UpdatesPage?,
    recovering: Copying,
    actions: UpdatesActions,
    onOpen: (OpenedUpdates) -> Unit,
    onCloseAll: () -> Unit,
) {
    val overview = (uiState.overview as? LoadState.Content)?.data
    val onInstall = {
        onCloseAll()
        actions.onInstall()
    }
    val onCheckNow = {
        onCloseAll()
        actions.onCheckNow()
    }
    when {
        uiState.overview == LoadState.Loading -> {
            DockGettingRow(Res.string.common_settings_updates_mobile_getting)
        }

        overview == null || page == null -> {
            TryAgainRow(actions.onRefresh)
        }

        page is UpdatesPage.Working -> {
            DockWorkingRow(stringResource(Res.string.common_settings_updates_mobile_comes_back))
        }

        page is UpdatesPage.NotFollowed -> {
            DockTryAgainRow(onClick = actions.onFollowAgain)
        }

        page is UpdatesPage.Recovery -> {
            // Nothing on the server says that a failed rollback was put right, so the admin does.
            val done =
                DockChoice(stringResource(Res.string.common_settings_updates_mobile_done), actions.onDone)
                    .takeIf { page.run.reason == UpdateRunReason.RollbackFailed }
            DockCopyCommandRow(recovering, choices = listOfNotNull(done))
        }

        page is UpdatesPage.Ended -> {
            EndedRow(uiState, overview, page.run, actions, onInstall)
        }

        page is UpdatesPage.Resting -> {
            RestingRow(uiState, overview, page, onInstall, onCheckNow, onOpen)
        }
    }
}

/** A run that didn't work is tried again, where the release can still be installed. */
@Composable
private fun EndedRow(
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    run: UpdateRun,
    actions: UpdatesActions,
    onInstall: () -> Unit,
) {
    val done = stringResource(Res.string.common_settings_updates_mobile_done)
    when {
        run.state == UpdateRunState.Succeeded -> {
            DockButtonRow(text = done, onClick = actions.onBack)
        }

        overview.offer() == UpdateOffer.Newer && overview.way() == UpdateWay.Settings -> {
            OnlineRow(
                text = stringResource(Res.string.mobile_states_try_again),
                icon = Res.drawable.ic_refresh_cw,
                offline = uiState.offline,
                busy = uiState.installing,
                onClick = onInstall,
            )
        }

        else -> {
            DockButtonRow(text = done, onClick = actions.onDone)
        }
    }
}

@Composable
private fun RestingRow(
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    page: UpdatesPage.Resting,
    onInstall: () -> Unit,
    onCheckNow: () -> Unit,
    onOpen: (OpenedUpdates) -> Unit,
) {
    val newer = page.offer == UpdateOffer.Newer
    val checkNow = stringResource(Res.string.common_settings_updates_check_button)
    // In git mode everything is in the list already.
    val onOptions = { onOpen(OpenedUpdates.Options) }.takeIf { newer && overview.gitSource == null }
    val check =
        DockAction(label = checkNow, icon = Res.drawable.ic_refresh_cw, onClick = onCheckNow)
            .takeIf { overview.check.enabled && !uiState.offline }
    when {
        newer && page.way == UpdateWay.Settings -> {
            OnlineRow(
                text =
                    if (overview.gitSource != null) {
                        stringResource(Res.string.common_settings_updates_git_button)
                    } else {
                        stringResource(Res.string.mobile_app_updates_install, overview.latest?.version.orEmpty())
                    },
                icon = Res.drawable.ic_download,
                offline = uiState.offline,
                // While the branch switches, the server refuses to build one.
                busy = uiState.installing || uiState.switchingTo != null,
                onClick = onInstall,
                onOptions = onOptions,
                secondary = check,
            )
        }

        newer && page.way == UpdateWay.PullImage -> {
            DockButtonRow(
                text = stringResource(Res.string.common_settings_updates_mobile_show_command),
                onClick = { onOpen(OpenedUpdates.PullImage) },
                onOptions = onOptions,
                secondary = check,
                main = false,
            )
        }

        overview.check.enabled -> {
            OnlineRow(
                text = checkNow,
                icon = Res.drawable.ic_refresh_cw,
                offline = uiState.offline,
                offlineText = Res.string.common_settings_updates_mobile_offline_check,
                busy = uiState.checking,
                onClick = onCheckNow,
                onOptions = onOptions,
            )
        }

        else -> {
            DockButtonRow(
                text = stringResource(Res.string.common_settings_updates_mobile_checks_off),
                onClick = {},
                enabled = false,
                onOptions = onOptions,
            )
        }
    }
}

/** A wide button that needs the server: greyed offline, when its words say why. */
@Composable
private fun OnlineRow(
    text: String,
    icon: DrawableResource,
    offline: Boolean,
    busy: Boolean,
    onClick: () -> Unit,
    offlineText: StringResource = Res.string.common_settings_updates_mobile_offline,
    onOptions: (() -> Unit)? = null,
    secondary: DockAction? = null,
) = DockButtonRow(
    text = if (offline) stringResource(offlineText) else text,
    icon = icon,
    onClick = onClick,
    enabled = !offline,
    busy = busy,
    onOptions = onOptions,
    secondary = secondary,
)
