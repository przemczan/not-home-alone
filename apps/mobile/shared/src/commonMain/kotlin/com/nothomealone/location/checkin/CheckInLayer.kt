package com.nothomealone.location.checkin

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_check_in_sent
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString

/**
 * [CheckInSheet] wired to [viewModel], over the map or Today: once the check-in went, the sheet closes and [snackbar]
 * says so. Whoever shows it calls [CheckInViewModel.onOpen] as it opens [state]; [onDismiss] is called once it closed.
 */
@Composable
internal fun CheckInLayer(
    state: BottomSheetState,
    viewModel: CheckInViewModel,
    snackbar: SnackbarHostState,
    onDismiss: () -> Unit = {},
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    // The screen's, as Today takes this layer away once the sheet closed, while the snackbar still shows.
    val screenScope = LocalLifecycleOwner.current.lifecycleScope
    LaunchedEffect(viewModel, state, snackbar) {
        viewModel.notices.collect { notice ->
            when (notice) {
                CheckInNotice.Sent -> {
                    launch { state.hide() }
                    screenScope.launch { snackbar.show(getString(Res.string.location_check_in_sent)) }
                }
            }
        }
    }
    CheckInSheet(
        state = state,
        uiState = uiState,
        actions =
            CheckInActions(
                onText = viewModel::onText,
                onRecipient = viewModel::onRecipient,
                onPostToChat = viewModel::onPostToChat,
                onSend = viewModel::onSend,
            ),
        onDismiss = onDismiss,
    )
}
