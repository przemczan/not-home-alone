package com.nothomealone.location.ui.today

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInFields
import com.nothomealone.location.checkin.CheckInNotices
import com.nothomealone.location.checkin.CheckInViewModel
import com.nothomealone.location.checkin.positionText
import com.nothomealone.location.checkin.sendText
import com.nothomealone.modules.TodayAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_map_pin_check
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.location_check_in_title
import com.nothomealone.resources.location_today_check_in
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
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
    ): DockPanel? {
        CheckInForm(snackbar = snackbar, onClosed = onClosed, viewModel = koinViewModel())
        return null
    }
}

/** The check-in's fields in a sheet over Today, open from the start; [onClosed] once it closed with nothing on its way. */
@Composable
private fun CheckInForm(
    snackbar: SnackbarHostState,
    onClosed: () -> Unit,
    viewModel: CheckInViewModel,
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val sheet = rememberBottomSheetState()
    var dismissed by remember { mutableStateOf(false) }
    LaunchedEffect(viewModel, sheet) {
        viewModel.onOpen()
        sheet.show()
    }
    // Closed while it sends, it stays until the answer: "Check-in sent" would else wait for the next opening.
    LaunchedEffect(dismissed, uiState.sending) { if (dismissed && !uiState.sending) onClosed() }
    CheckInNotices(viewModel, snackbar, onSent = { scope.launch { sheet.hide() } })
    val actions = remember(viewModel) { CheckInActions(viewModel) }
    BottomSheet(
        state = sheet,
        onDismiss = { dismissed = true },
        title = stringResource(Res.string.location_check_in_title),
        footer = {
            Button(
                text = sendText(uiState),
                onClick = actions.onSend,
                leadingIcon = Res.drawable.ic_send,
                enabled = uiState.canSend,
                loading = uiState.sending,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        PanelText(positionText(uiState.position))
        CheckInFields(uiState, actions)
    }
}
