package com.nothomealone.location.connections

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plug
import com.nothomealone.resources.location_connections_know_allow
import com.nothomealone.resources.location_connections_know_own
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.PanelError
import org.jetbrains.compose.resources.stringResource

/** The choice in a panel where the member pauses or stopped, which sharing doesn't end. */
internal class ConnectionsGoingOn(
    val choice: ConnectionsChoice,
    /** A yes while the panel was open covered sending without sharing, so back on needs no offer. */
    val allowedAll: Boolean,
)

/**
 * The choice of [uiState] for a panel that says what goes on without sharing: once it was on while the panel was open, it
 * stays there when switched off, so it can be switched back. Null while it wasn't.
 */
@Composable
internal fun rememberConnectionsGoingOn(uiState: ConnectionsChoiceUiState): ConnectionsGoingOn? {
    val choice = uiState.known
    var wasOn by remember { mutableStateOf(choice?.mayKnow == true) }
    var allowedAll by remember { mutableStateOf(choice?.withoutSharing == true) }
    if (choice?.mayKnow == true && !wasOn) wasOn = true
    if (choice?.withoutSharing == true && !allowedAll) allowedAll = true
    return if (choice != null && wasOn) ConnectionsGoingOn(choice, allowedAll) else null
}

/**
 * The switch that ends what goes on for connections while the member doesn't share. An earlier yes stopped with the sharing,
 * so it can be allowed instead.
 */
@Composable
internal fun ConnectionsGoingOnSwitch(
    goingOn: ConnectionsGoingOn,
    uiState: ConnectionsChoiceUiState,
    means: ConnectionsMeans,
    actions: ConnectionsActions,
) {
    val choice = goingOn.choice
    if (choice.isEarlierYes) {
        OptionRow(
            text = stringResource(Res.string.location_connections_know_own),
            icon = Res.drawable.ic_plug,
            supporting = stringResource(earlierYesText(means.isChild)),
            value = stringResource(Res.string.location_connections_know_allow),
            enabled = !means.offline,
            onClick = actions.onOffer,
            modifier = Modifier.testTag("location-connections-allow"),
        )
    } else {
        OptionSwitchRow(
            text = stringResource(Res.string.location_connections_know_own),
            icon = Res.drawable.ic_plug,
            supporting = stringResource(whileNotSharingText(choice)),
            checked = choice.mayKnow,
            enabled = !uiState.busy && !means.offline,
            onCheckedChange = { on -> if (on && !goingOn.allowedAll) actions.onOffer() else actions.onChange(on) },
            modifier = Modifier.testTag("location-connections-switch"),
        )
    }
    uiState.failure?.let { PanelError(stringResource(saveFailureText(it, choice))) }
}
