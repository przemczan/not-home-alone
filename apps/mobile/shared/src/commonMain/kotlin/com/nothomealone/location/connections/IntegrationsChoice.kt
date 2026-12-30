package com.nothomealone.location.connections

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.sharing.OwnSwitch
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_circle_help
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_map_pin
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.resources.location_connections_know_offline
import com.nothomealone.resources.location_connections_know_retry
import com.nothomealone.resources.location_location_switch_integrations_allow_too
import com.nothomealone.resources.location_location_switch_integrations_child_decided
import com.nothomealone.resources.location_location_switch_integrations_child_label
import com.nothomealone.resources.location_location_switch_integrations_choose_places
import com.nothomealone.resources.location_location_switch_integrations_connected
import com.nothomealone.resources.location_location_switch_integrations_label
import com.nothomealone.resources.location_location_switch_integrations_learn_no_place
import com.nothomealone.resources.location_location_switch_integrations_learn_place
import com.nothomealone.resources.location_location_switch_integrations_learn_places
import com.nothomealone.resources.location_location_switch_integrations_load_failed
import com.nothomealone.resources.location_location_switch_integrations_older_yes
import com.nothomealone.resources.location_location_switch_integrations_older_yes_now
import com.nothomealone.resources.location_location_switch_integrations_parent_chooses
import com.nothomealone.resources.location_location_switch_integrations_tick_places
import com.nothomealone.resources.location_location_switch_integrations_told
import com.nothomealone.resources.location_phone_your_location_outside_family
import com.nothomealone.resources.location_your_location_mode_off
import com.nothomealone.resources.location_your_location_mode_on
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.NoteRow
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** What integrations learn of the member: only whether they are at the ticked places, named. */
@Composable
internal fun integrationsLearnText(choice: ConnectionsChoice): String =
    placesText(
        choice,
        none = Res.string.location_location_switch_integrations_learn_no_place,
        one = Res.string.location_location_switch_integrations_learn_place,
        several = Res.string.location_location_switch_integrations_learn_places,
    )

/** Who is told, or who is connected while the choice is off. */
@Composable
internal fun integrationsWhoText(choice: ConnectionsChoice): String =
    stringResource(
        if (choice.mayKnow) {
            Res.string.location_location_switch_integrations_told
        } else {
            Res.string.location_location_switch_integrations_connected
        },
        connectionNames(choice),
    )

/** What they learn and who they are, and who can tick the first place for a member who can't. */
@Composable
private fun integrationsText(
    choice: ConnectionsChoice,
    mayTickPlaces: Boolean,
): String =
    listOfNotNull(
        integrationsLearnText(choice),
        if (choice.places.isEmpty() && !mayTickPlaces) {
            stringResource(Res.string.location_location_switch_integrations_parent_chooses)
        } else {
            null
        },
        integrationsWhoText(choice),
    ).joinToString(" ")

/**
 * "Share with integrations", the last option under "Who sees you", only while something connected asks for it
 * (docs/location/decisions/0012-one-location-switch.md#integrations). It is saved at once; a yes while location is off
 * asks to turn it on instead ([onAskToTurnOn]).
 */
@Composable
internal fun IntegrationsChoice(
    uiState: ConnectionsChoiceUiState,
    means: ConnectionsMeans,
    switch: OwnSwitch,
    actions: ConnectionsActions,
    onAskToTurnOn: () -> Unit,
    onOpenPlaces: () -> Unit,
) {
    val choice = uiState.known
    if (uiState.choice is LoadState.Error) {
        PanelLabel(stringResource(Res.string.location_phone_your_location_outside_family))
        PanelText(stringResource(Res.string.location_location_switch_integrations_load_failed))
        OptionRow(stringResource(Res.string.location_connections_know_retry), Res.drawable.ic_refresh_cw, onClick = actions.onRetry)
        return
    }
    if (choice == null || choice.connections.isEmpty()) return
    val allow = if (switch.mode == YourLocationMode.Off) onAskToTurnOn else ({ actions.onChange(true) })
    val mayChange = !uiState.busy && !means.offline
    PanelLabel(stringResource(Res.string.location_phone_your_location_outside_family))
    OptionSwitchRow(
        text = stringResource(Res.string.location_location_switch_integrations_label),
        icon = Res.drawable.ic_plug,
        supporting = integrationsText(choice, means.mayTickPlaces),
        checked = choice.mayKnow,
        enabled = mayChange && (choice.mayKnow || switch.mayTurnOn),
        onCheckedChange = { on -> if (on) allow() else actions.onChange(false) },
        modifier = Modifier.testTag("location-integrations-switch"),
    )
    uiState.failure?.let { PanelError(stringResource(saveFailureText(it, choice))) }
    if (means.offline) NoteRow(stringResource(Res.string.location_connections_know_offline), Res.drawable.ic_wifi_off)
    if (choice.places.isEmpty() && means.mayTickPlaces) {
        NoteRow(
            text = stringResource(Res.string.location_location_switch_integrations_tick_places),
            icon = Res.drawable.ic_map_pin,
            supporting = stringResource(Res.string.location_location_switch_integrations_choose_places),
            onClick = closeThen(onOpenPlaces),
        )
    }
    if (choice.isEarlierYes) {
        val mayAllow = mayChange && switch.mayTurnOn
        NoteRow(
            text =
                stringResource(
                    if (switch.onWithNobody) {
                        Res.string.location_location_switch_integrations_older_yes_now
                    } else {
                        Res.string.location_location_switch_integrations_older_yes
                    },
                ),
            icon = Res.drawable.ic_circle_help,
            supporting = if (mayAllow) stringResource(Res.string.location_location_switch_integrations_allow_too) else null,
            onClick = if (mayAllow) allow else null,
        )
    }
}

/** What a Parent decided about integrations for a Child without control, who sees it and can't change it. */
@Composable
internal fun IntegrationsDecidedByParent(uiState: ConnectionsChoiceUiState) {
    val choice = uiState.known
    if (choice == null || choice.connections.isEmpty()) return
    PanelLabel(stringResource(Res.string.location_phone_your_location_outside_family))
    ScreenRow(
        title = stringResource(Res.string.location_location_switch_integrations_child_label),
        supporting =
            "${integrationsText(choice, mayTickPlaces = false)} " +
                stringResource(Res.string.location_location_switch_integrations_child_decided),
        value =
            stringResource(
                if (choice.mayKnow) Res.string.location_your_location_mode_on else Res.string.location_your_location_mode_off,
            ),
        lead = { Icon(Res.drawable.ic_plug, contentDescription = null, tint = NhaTheme.colors.foreground) },
        trailing = { Icon(Res.drawable.ic_lock, contentDescription = null, tint = NhaTheme.colors.mutedForeground) },
        wrap = true,
        modifier = Modifier.testTag("location-integrations-decided"),
    )
}
