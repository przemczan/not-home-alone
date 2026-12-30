package com.nothomealone.location.turnon

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.LocationTurnOnRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.DockPanel
import org.koin.compose.viewmodel.koinViewModel

/**
 * Asks to turn location on from the screen that calls it, through its [viewModel]: call [TurnOnViewModel.ask], and show
 * the panel returned in the screen's dock, in place of any other, while it isn't null. [onAskedInStep] is told what is
 * asked in the step instead, just before that is pushed.
 */
@Composable
internal fun turnOnSlot(
    navigator: ShellNavigator,
    viewModel: TurnOnViewModel = koinViewModel(key = "location-turn-on"),
    onAskedInStep: (TurnOnFor) -> Unit = {},
): DockPanel? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val askedInStep by rememberUpdatedState(onAskedInStep)
    LaunchedEffect(viewModel, navigator) {
        viewModel.toPush.collect { route ->
            if (route is LocationTurnOnRoute) askedInStep(route.turnOnFor)
            navigator.push(route)
        }
    }
    return uiState?.let { turnOnPanel(it, TurnOnActions(viewModel)) }
}

/** The panel of [uiState]. */
@Composable
internal fun turnOnPanel(
    uiState: TurnOnPanelUiState,
    actions: TurnOnActions,
): DockPanel = turnOnPanel(uiState.asked, uiState.busy, uiState.failure, deviceTimeZone(), actions)

internal fun TurnOnActions(viewModel: TurnOnViewModel) =
    TurnOnActions(
        onRetry = viewModel::onRetry,
        onPick = viewModel::onPick,
        onChoosePeople = viewModel::onChoosePeople,
        onTurnOn = viewModel::onTurnOn,
        onNotNow = viewModel::onNotNow,
    )
