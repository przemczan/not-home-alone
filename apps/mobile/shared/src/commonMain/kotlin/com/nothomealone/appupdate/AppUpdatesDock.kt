package com.nothomealone.appupdate

import androidx.compose.runtime.Composable
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_settings_updates_check_button
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.mobile_app_updates_confirm
import com.nothomealone.resources.mobile_app_updates_getting
import com.nothomealone.resources.mobile_app_updates_install
import com.nothomealone.resources.mobile_app_updates_install_offline
import com.nothomealone.resources.mobile_app_updates_installed
import com.nothomealone.resources.mobile_app_updates_keep_open
import com.nothomealone.resources.mobile_app_updates_older_versions
import com.nothomealone.resources.mobile_app_updates_permission_not_now
import com.nothomealone.resources.mobile_app_updates_permission_open_settings
import com.nothomealone.resources.mobile_app_updates_permission_text
import com.nothomealone.resources.mobile_app_updates_permission_title
import com.nothomealone.resources.mobile_app_updates_release_notes
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockGettingRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.screenPanel
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource

/**
 * App updates' dock: the install or what it is doing, and over it the step that asks for Android's permission, else the
 * version whose row was tapped ([opened]).
 */
@Composable
internal fun AppUpdatesDock(
    state: DockState,
    uiState: AppUpdatesUiState,
    opened: UpdateVersion?,
    offline: Boolean,
    timeZone: TimeZone,
    actions: AppUpdatesActions,
    onClose: () -> Unit,
) {
    val step = uiState.step
    val busy = step.inProgress
    Dock(
        state = state,
        panel =
            screenPanel {
                when {
                    step == InstallStep.AskingPermission -> permissionPanel(actions)
                    opened != null -> versionPanel(opened, offline, busy, timeZone, actions, onClose)
                    else -> null
                }
            },
    ) {
        when {
            // Leaving the screen ends the download, so the words don't say it may be left.
            step is InstallStep.Downloading -> {
                DockWorkingRow(stringResource(Res.string.mobile_app_updates_keep_open), onStop = actions.onStopDownload)
            }

            step == InstallStep.Installing -> {
                DockWorkingRow(stringResource(Res.string.mobile_app_updates_confirm))
            }

            uiState.chosen != null -> {
                InstallRow(uiState.chosen, offline, onInstall = actions.onInstall)
            }

            // This app is the newest.
            (uiState.versions as? LoadState.Content)?.data?.isNotEmpty() == true -> {
                TryAgainRow(actions.onRefresh, text = stringResource(Res.string.common_settings_updates_check_button))
            }

            uiState.versions != LoadState.Loading -> {
                TryAgainRow(actions.onRefresh)
            }

            else -> {
                DockGettingRow(Res.string.mobile_app_updates_getting)
            }
        }
    }
}

/** "Install 0.4.1", greyed offline, when its words say why. */
@Composable
private fun InstallRow(
    version: AppVersion,
    offline: Boolean,
    onInstall: () -> Unit,
    choices: List<DockChoice> = emptyList(),
) = DockButtonRow(
    text =
        if (offline) {
            stringResource(Res.string.mobile_app_updates_install_offline)
        } else {
            stringResource(Res.string.mobile_app_updates_install, version.toString())
        },
    icon = Res.drawable.ic_download,
    onClick = onInstall,
    enabled = !offline,
    choices = choices,
)

/** One version: its notes, and installing it when it is newer than this app, or why an older one can't be. */
@Composable
private fun versionPanel(
    version: UpdateVersion,
    offline: Boolean,
    busy: Boolean,
    timeZone: TimeZone,
    actions: AppUpdatesActions,
    onClose: () -> Unit,
): DockPanel {
    val title = version.version.toString()
    val released = releasedText(version, timeZone)
    val notes = stringResource(Res.string.mobile_app_updates_release_notes)
    val openNotes = { actions.onOpenReleaseNotes(version) }
    return DockPanel(
        key = "version-$title",
        title = title,
        onClose = onClose,
        row = {
            if (version.choosable && !busy) {
                InstallRow(
                    version = version.version,
                    offline = offline,
                    onInstall = closeThen { actions.onInstallVersion(version.version) },
                    choices = listOf(DockChoice(notes, openNotes)),
                )
            } else {
                DockButtonRow(text = notes, icon = Res.drawable.ic_external_link, onClick = openNotes, main = false)
            }
        },
    ) {
        PanelTitle(title, supporting = released)
        if (version.installed) {
            PanelText(stringResource(Res.string.mobile_app_updates_installed))
        } else if (!version.choosable) {
            PanelText(stringResource(Res.string.mobile_app_updates_older_versions))
        }
    }
}

/** Why Android's setting opens, before it does. */
@Composable
private fun permissionPanel(actions: AppUpdatesActions): DockPanel {
    val title = stringResource(Res.string.mobile_app_updates_permission_title)
    return DockPanel(
        key = "install-permission",
        title = title,
        onClose = actions.onDismissPermission,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.mobile_app_updates_permission_open_settings),
                onClick = actions.onOpenInstallSetting,
                choices = listOf(DockChoice(stringResource(Res.string.mobile_app_updates_permission_not_now), actions.onDismissPermission)),
                hasCross = false,
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.mobile_app_updates_permission_text))
    }
}
