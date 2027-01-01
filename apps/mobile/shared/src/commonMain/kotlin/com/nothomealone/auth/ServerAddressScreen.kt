package com.nothomealone.auth

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_globe
import com.nothomealone.resources.mobile_sign_in_server_checking
import com.nothomealone.resources.mobile_sign_in_server_checking_field
import com.nothomealone.resources.mobile_sign_in_server_continue
import com.nothomealone.resources.mobile_sign_in_server_errors_needs_https
import com.nothomealone.resources.mobile_sign_in_server_errors_not_not_home_alone
import com.nothomealone.resources.mobile_sign_in_server_errors_unreachable
import com.nothomealone.resources.mobile_sign_in_server_errors_untrusted_certificate
import com.nothomealone.resources.mobile_sign_in_server_from_link
import com.nothomealone.resources.mobile_sign_in_server_hint
import com.nothomealone.resources.mobile_sign_in_server_label
import com.nothomealone.resources.mobile_sign_in_server_status
import com.nothomealone.resources.mobile_sign_in_server_title
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockWorkingRow
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.StatusDot
import com.nothomealone.ui.components.rememberHeldTextFieldState
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** The server address screen's route: no server chosen yet. */
@Serializable
data object ServerAddressRoute

/** The server address screen, bound to its [ServerAddressViewModel]. */
@Composable
fun ServerAddressScreen(viewModel: ServerAddressViewModel = koinViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    ServerAddressContent(
        state = state,
        onAddressChange = viewModel::onAddressChange,
        onContinue = viewModel::onContinue,
        onStop = viewModel::onStop,
    )
}

/**
 * The family server's address, focused at once so the keyboard is up, whose Done does what "Continue" in the dock does.
 * A failed check puts the keyboard down and says why under the field. While it checks, the dock's cross and system back
 * stop it; else system back closes the app, as this is its first screen.
 */
@Composable
fun ServerAddressContent(
    state: ServerAddressUiState,
    onAddressChange: (String) -> Unit,
    onContinue: () -> Unit,
    modifier: Modifier = Modifier,
    onStop: () -> Unit = {},
) {
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = state.checking,
        onBackCompleted = onStop,
    )
    ScreenLayout(
        title = stringResource(Res.string.mobile_sign_in_server_title),
        status =
            if (state.checking) {
                ScreenStatus(stringResource(Res.string.mobile_sign_in_server_checking), StatusDot.Live)
            } else {
                ScreenStatus(stringResource(Res.string.mobile_sign_in_server_status))
            },
        dock = { dock ->
            Dock(state = dock) {
                if (state.checking) {
                    DockWorkingRow(text = stringResource(Res.string.mobile_sign_in_server_checking_field), onStop = onStop)
                } else {
                    DockButtonRow(
                        text = stringResource(Res.string.mobile_sign_in_server_continue),
                        onClick = onContinue,
                        enabled = state.canContinue,
                    )
                }
            }
        },
        modifier = modifier,
    ) { padding ->
        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
            AddressField(state = state, onAddressChange = onAddressChange, onContinue = onContinue)
        }
    }
}

@Composable
private fun AddressField(
    state: ServerAddressUiState,
    onAddressChange: (String) -> Unit,
    onContinue: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    val label = stringResource(Res.string.mobile_sign_in_server_label)
    LaunchedEffect(state.error) { if (state.error != null) focusManager.clearFocus() }

    SectionTitle(label)
    LineField(
        state = rememberHeldTextFieldState(state.typed, onAddressChange),
        label = label,
        kind = LineFieldKind.WebAddress,
        icon = Res.drawable.ic_globe,
        error = state.error?.let { errorMessage(it, state.errorAddress) },
        enabled = !state.checking,
        focusOnOpen = true,
        onDone = onContinue,
    )
    if (state.error == null) {
        ScreenHint(
            stringResource(
                if (state.fromLink) Res.string.mobile_sign_in_server_from_link else Res.string.mobile_sign_in_server_hint,
            ),
        )
    }
}

/** Each answer of the check in its own words; [address] is what was checked. */
@Composable
private fun errorMessage(
    error: ServerAddressError,
    address: String,
): String =
    when (error) {
        ServerAddressError.Unreachable -> stringResource(Res.string.mobile_sign_in_server_errors_unreachable)
        ServerAddressError.NotNotHomeAlone -> stringResource(Res.string.mobile_sign_in_server_errors_not_not_home_alone, address)
        ServerAddressError.NeedsHttps -> stringResource(Res.string.mobile_sign_in_server_errors_needs_https)
        ServerAddressError.UntrustedCertificate -> stringResource(Res.string.mobile_sign_in_server_errors_untrusted_certificate)
    }
