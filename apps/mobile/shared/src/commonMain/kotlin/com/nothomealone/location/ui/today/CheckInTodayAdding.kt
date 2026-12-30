package com.nothomealone.location.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInNotices
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.checkin.checkInPanel
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.location.turnon.turnOnSlot
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.location_today_check_in
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.koin.compose.viewmodel.koinViewModel

/** Check in from Today's dock: the map's own check-in, for a member with edit on Location, as on the map. */
object CheckInTodayAdding : TodayAdding {
    override val order: Int = 6

    override val label: StringResource = Res.string.location_today_check_in

    override val icon: DrawableResource = Res.drawable.ic_map_pin_check

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? = todayCheckInPanel(navigator, snackbar, onClosed, koinViewModel(), koinViewModel(key = "location-turn-on"))
}

/**
 * The map's check-in panel, open from the start, with the question to turn location on in its place while that is asked;
 * [onClosed] once it closed with nothing on its way.
 */
@Composable
internal fun todayCheckInPanel(
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
    viewModel: CheckInViewModel,
    turnOnViewModel: TurnOnViewModel,
): DockPanel? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    var closed by remember { mutableStateOf(false) }
    LaunchedEffect(viewModel) { viewModel.onOpen() }
    // Closed while it sends, it stays until the answer: "Check-in sent" would else wait for the next opening.
    LaunchedEffect(closed, uiState.sending) { if (closed && !uiState.sending) onClosed() }
    val turnOnPanel = turnOnSlot(navigator, turnOnViewModel)
    CheckInNotices(
        viewModel = viewModel,
        snackbar = snackbar,
        onSent = { closed = true },
        onAskToTurnOn = turnOnViewModel::ask,
        askingToTurnOn = turnOnPanel != null,
    )
    if (closed) return null
    return turnOnPanel ?: checkInPanel(uiState, remember(viewModel) { CheckInActions(viewModel) }, onClose = { closed = true })
}
