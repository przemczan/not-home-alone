package com.nothomealone.location.reminders

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell_plus
import com.nothomealone.resources.location_reminders_own_location_description
import com.nothomealone.resources.location_reminders_own_location_label
import com.nothomealone.resources.location_reminders_own_location_pause_still_sends
import com.nothomealone.ui.components.OptionSwitchRow
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** "Use my location for my own reminders", saved as it is switched, for the panels where [RemindersUiState.offersOwnLocation]. */
@Composable
internal fun OwnLocationSwitch(
    uiState: RemindersUiState,
    supporting: String,
    onUseOwnLocation: (Boolean) -> Unit,
) {
    OptionSwitchRow(
        text = stringResource(Res.string.location_reminders_own_location_label),
        supporting = supporting,
        icon = Res.drawable.ic_bell_plus,
        checked = uiState.list?.ownLocation?.on == true,
        enabled = !uiState.busy,
        onCheckedChange = onUseOwnLocation,
        modifier = Modifier.testTag("location-own-reminders-switch"),
    )
}

/** What the switch says where sharing is paused or stopped: that the phone still sends, or what it would send for. */
@Composable
internal fun stillSendsText(uiState: RemindersUiState): String {
    val sendsFor = uiState.sendsFor
    return if (sendsFor > 0) {
        pluralStringResource(Res.plurals.location_reminders_own_location_pause_still_sends, sendsFor, sendsFor)
    } else {
        stringResource(Res.string.location_reminders_own_location_description)
    }
}
