package com.nothomealone.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_sign_in_server_checking
import com.nothomealone.resources.mobile_sign_in_server_continue
import com.nothomealone.resources.mobile_sign_in_server_errors_needs_https
import com.nothomealone.resources.mobile_sign_in_server_errors_not_not_home_alone
import com.nothomealone.resources.mobile_sign_in_server_errors_unreachable
import com.nothomealone.resources.mobile_sign_in_server_errors_untrusted_certificate
import com.nothomealone.resources.mobile_sign_in_server_hint
import com.nothomealone.resources.mobile_sign_in_server_intro
import com.nothomealone.resources.mobile_sign_in_server_label
import com.nothomealone.resources.mobile_sign_in_server_prefix
import com.nothomealone.resources.mobile_sign_in_server_title
import com.nothomealone.resources.mobile_sign_in_try_again
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Design 1.1 and 1.2's route: no server chosen yet. */
@Serializable
data object ServerAddressRoute

/** Design 1.1 and 1.2, bound to its [ServerAddressViewModel]. System back isn't taken: it closes the app. */
@Composable
fun ServerAddressScreen(viewModel: ServerAddressViewModel = koinViewModel()) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    ServerAddressContent(state = state, onAddressChange = viewModel::onAddressChange, onContinue = viewModel::onContinue)
}

/**
 * Design 1.1: the family server's address after a fixed `https://`, focused at once so the keyboard is
 * up, with "Continue" pinned above it; the keyboard's Go key does the same. Design 1.2: a failed check
 * puts the keyboard down and shows its own words under the field, and the button reads "Try again".
 */
@Composable
fun ServerAddressContent(
    state: ServerAddressUiState,
    onAddressChange: (String) -> Unit,
    onContinue: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LogoScreen(
        modifier = modifier,
        actions = {
            Button(
                text =
                    stringResource(
                        if (state.error != null) Res.string.mobile_sign_in_try_again else Res.string.mobile_sign_in_server_continue,
                    ),
                onClick = onContinue,
                enabled = state.canContinue,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        Column(
            modifier = Modifier.padding(top = NhaSpacing.space6),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space6),
        ) {
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Text(
                    text = stringResource(Res.string.mobile_sign_in_server_title),
                    style = NhaTheme.typography.pageTitle,
                    color = NhaTheme.colors.foreground,
                    modifier = Modifier.semantics { heading() },
                )
                Text(
                    text = stringResource(Res.string.mobile_sign_in_server_intro),
                    style = NhaTheme.typography.body,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
            AddressField(state = state, onAddressChange = onAddressChange, onContinue = onContinue)
        }
    }
}

/** The address field, kept in step with [ServerAddressUiState.typed] both ways. */
@Composable
private fun AddressField(
    state: ServerAddressUiState,
    onAddressChange: (String) -> Unit,
    onContinue: () -> Unit,
) {
    val text = rememberTextFieldState(state.typed)
    val typed by rememberUpdatedState(state.typed)
    val onChange by rememberUpdatedState(onAddressChange)
    val focusRequester = remember { FocusRequester() }
    val focusManager = LocalFocusManager.current

    // The model cleans a pasted address to its host; the field shows what it kept.
    LaunchedEffect(state.typed) {
        if (text.text.toString() != state.typed) text.setTextAndPlaceCursorAtEnd(state.typed)
    }
    LaunchedEffect(text) {
        snapshotFlow { text.text.toString() }.collect { if (it != typed) onChange(it) }
    }
    LaunchedEffect(Unit) { focusRequester.requestFocus() }
    LaunchedEffect(state.error) { if (state.error != null) focusManager.clearFocus() }

    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Field(
            label = stringResource(Res.string.mobile_sign_in_server_label),
            hint = if (state.checking) null else stringResource(Res.string.mobile_sign_in_server_hint),
            error = state.error?.let { errorMessage(it, state.errorAddress) },
        ) { control ->
            Input(
                state = text,
                field = control,
                prefix = stringResource(Res.string.mobile_sign_in_server_prefix),
                enabled = !state.checking,
                keyboardOptions =
                    KeyboardOptions(
                        capitalization = KeyboardCapitalization.None,
                        autoCorrectEnabled = false,
                        keyboardType = KeyboardType.Uri,
                        imeAction = ImeAction.Go,
                    ),
                onKeyboardAction = { onContinue() },
                modifier = Modifier.focusRequester(focusRequester),
            )
        }
        if (state.checking) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Spinner(contentDescription = null)
                Text(
                    text = stringResource(Res.string.mobile_sign_in_server_checking),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
        }
    }
}

/** Each answer of the check in its own words, naming the [address] it was given (design 1.2). */
@Composable
private fun errorMessage(
    error: ServerAddressError,
    address: String,
): String =
    when (error) {
        ServerAddressError.Unreachable -> stringResource(Res.string.mobile_sign_in_server_errors_unreachable, address)
        ServerAddressError.NotNotHomeAlone -> stringResource(Res.string.mobile_sign_in_server_errors_not_not_home_alone, address)
        ServerAddressError.NeedsHttps -> stringResource(Res.string.mobile_sign_in_server_errors_needs_https)
        ServerAddressError.UntrustedCertificate -> stringResource(Res.string.mobile_sign_in_server_errors_untrusted_certificate)
    }
