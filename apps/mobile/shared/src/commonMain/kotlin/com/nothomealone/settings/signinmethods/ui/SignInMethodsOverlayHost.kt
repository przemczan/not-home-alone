package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import com.nothomealone.platform.TextSharer
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.rememberBottomSheetState
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

/**
 * The sheet or dialog open over Sign-in methods, as [overlay] says: Add an authenticator app (13.2, 13.13),
 * the recovery codes (13.3), the password (13.5), a passkey (13.11), Add a passkey (13.14), or the dialog that
 * asks before a change (13.10, 13.12). Each slides in when it opens and out when [overlay] moves on; closed by the member, it
 * asks [viewModel], which keeps the codes sheet until they're ticked, and anything mid-change.
 */
@Composable
fun SignInMethodsOverlayHost(
    overlay: SignInMethodsOverlay?,
    viewModel: SignInMethodsViewModel,
    textSharer: TextSharer = koinInject(),
) {
    val actions =
        remember(viewModel) {
            SignInMethodsOverlayActions(
                onAuthenticatorAppNameChanged = viewModel::onAuthenticatorAppNameChanged,
                onAuthenticatorAppCodeChanged = viewModel::onAuthenticatorAppCodeChanged,
                onOpenInAuthenticatorApp = viewModel::onOpenInAuthenticatorApp,
                onAddAuthenticatorApp = viewModel::onAddAuthenticatorAppConfirmed,
                onRestartAuthenticatorApp = viewModel::onRestartAuthenticatorApp,
                onRecoveryCodesSavedChanged = viewModel::onRecoveryCodesSavedChanged,
                onPasswordEdited = viewModel::onPasswordEdited,
                onSavePassword = viewModel::onSavePassword,
                onAddPasskeyNameChanged = viewModel::onAddPasskeyNameChanged,
                onCreatePasskey = viewModel::onCreatePasskey,
                onPasskeyNameChanged = viewModel::onPasskeyNameChanged,
                onSavePasskeyName = viewModel::onSavePasskeyName,
                onRemovePasskey = viewModel::onRemovePasskey,
                onConfirmed = viewModel::onConfirmed,
                onDismiss = viewModel::onDismiss,
            )
        }
    SignInMethodsOverlayHost(overlay = overlay, actions = actions, textSharer = textSharer)
}

/** What the sheets and the dialog do, as [SignInMethodsViewModel] has it. */
internal class SignInMethodsOverlayActions(
    val onAuthenticatorAppNameChanged: (String) -> Unit = {},
    val onAuthenticatorAppCodeChanged: (String) -> Unit = {},
    val onOpenInAuthenticatorApp: () -> Unit = {},
    val onAddAuthenticatorApp: () -> Unit = {},
    val onRestartAuthenticatorApp: () -> Unit = {},
    val onRecoveryCodesSavedChanged: (Boolean) -> Unit = {},
    val onPasswordEdited: () -> Unit = {},
    val onSavePassword: (String) -> Unit = {},
    val onAddPasskeyNameChanged: (String) -> Unit = {},
    val onCreatePasskey: () -> Unit = {},
    val onPasskeyNameChanged: (String) -> Unit = {},
    val onSavePasskeyName: () -> Unit = {},
    val onRemovePasskey: (PasskeyItem) -> Unit = {},
    val onConfirmed: () -> Unit = {},
    /** Answers whether it closed, as [SignInMethodsViewModel.onDismiss]. */
    val onDismiss: () -> Boolean = { true },
)

/** [SignInMethodsOverlayHost] on [actions], for the screen's tests. */
@Composable
internal fun SignInMethodsOverlayHost(
    overlay: SignInMethodsOverlay?,
    actions: SignInMethodsOverlayActions,
    textSharer: TextSharer,
) {
    OverlaySheet(open = overlay as? SignInMethodsOverlay.AddAuthenticatorApp, onDismiss = actions.onDismiss) { shown, state, onDismissed ->
        TotpEnrolmentSheet(state = state, sheet = shown, actions = actions, onDismissed = onDismissed)
    }
    OverlaySheet(open = overlay as? SignInMethodsOverlay.RecoveryCodes, onDismiss = actions.onDismiss, fullHeight = true) {
        shown,
        state,
        onDismissed,
        ->
        RecoveryCodesSheet(state = state, sheet = shown, actions = actions, textSharer = textSharer, onDismissed = onDismissed)
    }
    OverlaySheet(open = overlay as? SignInMethodsOverlay.AddPasskey, onDismiss = actions.onDismiss) { shown, state, onDismissed ->
        AddPasskeySheet(state = state, sheet = shown, actions = actions, onDismissed = onDismissed)
    }
    OverlaySheet(open = overlay as? SignInMethodsOverlay.Password, onDismiss = actions.onDismiss) { shown, state, onDismissed ->
        PasswordSheet(state = state, sheet = shown, actions = actions, onDismissed = onDismissed)
    }
    OverlaySheet(open = overlay as? SignInMethodsOverlay.Passkey, onDismiss = actions.onDismiss) { shown, state, onDismissed ->
        PasskeySheet(state = state, sheet = shown, actions = actions, onDismissed = onDismissed)
    }
    ConfirmRemoveDialog(
        dialog = overlay as? SignInMethodsOverlay.Confirm,
        onConfirm = actions.onConfirmed,
        onDismiss = { actions.onDismiss() },
    )
}

/**
 * One kind of sheet: it opens to its whole height while [open] is given and slides away once it isn't,
 * still drawing what it last showed. The sheet's [content] calls onDismissed once it is off screen, however
 * it closed; only a sheet the member closed themselves, still open in the state, asks [onDismiss], so one
 * that gave way to the next, such as a passkey's to its dialog, doesn't close that one. Refused, it opens again.
 */
@Composable
private fun <T : SignInMethodsOverlay> OverlaySheet(
    open: T?,
    onDismiss: () -> Boolean,
    fullHeight: Boolean = false,
    content: @Composable (shown: T, state: BottomSheetState, onDismissed: () -> Unit) -> Unit,
) {
    val state = rememberBottomSheetState(fullHeight = fullHeight)
    val scope = rememberCoroutineScope()
    val stillOpen by rememberUpdatedState(open != null)
    var drawn by remember { mutableStateOf<T?>(null) }
    // Each opening is drawn afresh, so what was typed last time is gone.
    var opening by remember { mutableIntStateOf(0) }
    open?.let { drawn = it }
    LaunchedEffect(open != null) {
        if (open != null) {
            opening++
            state.expand()
        } else {
            state.hide()
        }
    }
    drawn?.let { shown ->
        key(opening) {
            content(shown, state) {
                if (stillOpen && !onDismiss()) scope.launch { state.expand() }
            }
        }
    }
}

/**
 * A field's text as the ViewModel holds it in [value]: each edit goes to [onEdit], and a change the
 * ViewModel makes itself, such as clearing a wrong code, shows in the field without coming back as an edit.
 * The ViewModel keeps the text, so the field isn't saved with the activity's state, where a password typed
 * in it, such as an admin's one-time password, would be written too.
 */
@Composable
internal fun rememberHeldTextFieldState(
    value: String,
    onEdit: (String) -> Unit,
): TextFieldState {
    val state = remember { TextFieldState(value) }
    val held by rememberUpdatedState(value)
    val currentOnEdit by rememberUpdatedState(onEdit)
    LaunchedEffect(value) {
        if (state.text.toString() != value) state.setTextAndPlaceCursorAtEnd(value)
    }
    LaunchedEffect(state) {
        snapshotFlow { state.text.toString() }.drop(1).collect { if (it != held) currentOnEdit(it) }
    }
    return state
}
