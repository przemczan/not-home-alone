package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_server_updates
import com.nothomealone.resources.common_settings_updates_betas_label
import com.nothomealone.resources.common_settings_updates_container_body
import com.nothomealone.resources.common_settings_updates_container_title
import com.nothomealone.resources.common_settings_updates_mobile_betas_hint
import com.nothomealone.resources.common_settings_updates_mobile_by_hand
import com.nothomealone.resources.common_settings_updates_mobile_by_hand_text
import com.nothomealone.resources.common_settings_updates_mobile_came_with
import com.nothomealone.resources.common_settings_updates_mobile_switch_on
import com.nothomealone.resources.common_settings_updates_mobile_switch_on_text
import com.nothomealone.resources.common_settings_updates_release_last_update
import com.nothomealone.resources.common_settings_updates_release_notes_link
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_flask_conical
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.failureText
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.commandPanel
import org.jetbrains.compose.resources.stringResource

@Composable
internal fun openedPanel(
    opened: OpenedUpdates?,
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    clock: PhoneClock,
    onOpenFromOptions: (OpenedUpdates) -> Unit,
    onClose: () -> Unit,
): DockPanel? =
    when (opened) {
        null -> null
        OpenedUpdates.Options -> optionsPanel(overview, uiState, actions, clock, onOpenFromOptions, onClose)
        OpenedUpdates.Notes -> overview.latest?.let { notesPanel(it, actions.onOpenLink, onClose) }
        OpenedUpdates.LastUpdate -> overview.run?.let { lastUpdatePanel(it, clock, onClose) }
        OpenedUpdates.Branches -> overview.gitSource?.let { branchesPanel(it, actions.onSwitchBranch, onClose) }
        OpenedUpdates.PullImage -> pullImagePanel(onClose)
        OpenedUpdates.SwitchOn -> switchOnPanel(onClose)
        OpenedUpdates.ByHand -> overview.repository?.let { byHandPanel(it, onClose) }
    }

/** What the list holds when nothing newer is out. */
@Composable
private fun optionsPanel(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    clock: PhoneClock,
    onOpen: (OpenedUpdates) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_settings_mobile_server_updates)
    val details = updateDetails(overview, clock, actions.onOpenLink, onOpen)
    return DockPanel(key = OpenedUpdates.Options, title = title, onClose = onClose) {
        PanelTitle(title)
        details.forEach { detail ->
            val open = detail.onOpen
            if (open == null || detail.opensWeb) {
                DetailRow(
                    text = detail.text,
                    icon = detail.icon,
                    supporting = detail.supporting,
                    opensWeb = detail.opensWeb,
                    onClick = open,
                )
            } else {
                OptionRow(text = detail.text, icon = detail.icon, supporting = detail.supporting, onClick = closeThen(open))
            }
        }
        uiState.includeBetas?.takeIf { overview.check.enabled }?.let { on ->
            OptionSwitchRow(
                text = stringResource(Res.string.common_settings_updates_betas_label),
                icon = Res.drawable.ic_flask_conical,
                checked = on,
                onCheckedChange = actions.onIncludeBetas,
                supporting = stringResource(Res.string.common_settings_updates_mobile_betas_hint),
                enabled = !uiState.offline,
            )
        }
        uiState.betasError?.let { PanelError(stringResource(failureText(it))) }
    }
}

@Composable
private fun notesPanel(
    release: Release,
    onOpenLink: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_settings_updates_mobile_came_with, release.version)
    return DockPanel(
        key = OpenedUpdates.Notes,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.common_settings_updates_release_notes_link),
                icon = Res.drawable.ic_external_link,
                onClick = { onOpenLink(release.url) },
                main = false,
            )
        },
    ) {
        PanelTitle(title)
        if (release.notes.isNotBlank()) PanelText(release.notes)
    }
}

/** How the last update ended, and why. */
@Composable
private fun lastUpdatePanel(
    run: UpdateRun,
    clock: PhoneClock,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_settings_updates_release_last_update)
    val supporting = lastUpdateDetail(run, clock, onOpen = {}).supporting
    val reason = run.reason?.let { reasonText(it, run) }
    return DockPanel(key = OpenedUpdates.LastUpdate, title = title, onClose = onClose) {
        PanelTitle(title, supporting = supporting)
        if (reason != null) PanelText(reason)
    }
}

/** A server in a container is updated by pulling its image. */
@Composable
private fun pullImagePanel(onClose: () -> Unit): DockPanel =
    commandPanel(
        key = OpenedUpdates.PullImage,
        title = stringResource(Res.string.common_settings_updates_container_title),
        text = stringResource(Res.string.common_settings_updates_container_body),
        command = "$COMPOSE_PULL && $COMPOSE_UP",
        onClose = onClose,
    )

@Composable
private fun switchOnPanel(onClose: () -> Unit): DockPanel =
    commandPanel(
        key = OpenedUpdates.SwitchOn,
        title = stringResource(Res.string.common_settings_updates_mobile_switch_on),
        text = stringResource(Res.string.common_settings_updates_mobile_switch_on_text),
        command = UPDATE_FROM_UI_ON,
        onClose = onClose,
    )

@Composable
private fun byHandPanel(
    repository: String,
    onClose: () -> Unit,
): DockPanel =
    commandPanel(
        key = OpenedUpdates.ByHand,
        title = stringResource(Res.string.common_settings_updates_mobile_by_hand),
        text = stringResource(Res.string.common_settings_updates_mobile_by_hand_text),
        command = oneLiner(repository),
        onClose = onClose,
    )
