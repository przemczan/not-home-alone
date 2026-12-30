package com.nothomealone.location.ui.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.turnOnSlot
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel

/** The question before location turns on, asked from the map: its [panel] shows in place of the map's own while it isn't null. */
internal class MapTurnOn(
    val panel: DockPanel?,
    val ask: (TurnOnFor) -> Unit,
)

/**
 * Asks through [viewModel] over the open one of [panels], which "Not now" comes back to. A "Share for a while" starts as
 * location turns on, so its own panel is done then, or as soon as the step with the disclosure takes over.
 */
@Composable
internal fun mapTurnOn(
    navigator: ShellNavigator,
    panels: MapPanels,
    sharing: LocationSharingUiState,
    viewModel: TurnOnViewModel,
): MapTurnOn {
    val on = (sharing.sharing as? LoadState.Content)?.data?.mode == YourLocationMode.On
    var askedToShare by remember { mutableStateOf(false) }
    LaunchedEffect(on, panels) {
        if (on && askedToShare && panels.open == MapPanel.ShareForAWhile) panels.close()
        askedToShare = false
    }
    val panel = turnOnSlot(navigator, viewModel, onAskedInStep = { if (it is TurnOnFor.Share) panels.close() })
    return MapTurnOn(
        panel = panel,
        ask = { turnOnFor ->
            askedToShare = turnOnFor is TurnOnFor.Share
            viewModel.ask(turnOnFor)
        },
    )
}
