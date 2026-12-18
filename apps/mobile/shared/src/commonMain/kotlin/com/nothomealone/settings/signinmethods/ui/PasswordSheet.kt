package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_password_hint
import com.nothomealone.resources.accounts_password_rejected_breached
import com.nothomealone.resources.accounts_password_rejected_too_long
import com.nothomealone.resources.accounts_password_rejected_too_short
import com.nothomealone.resources.accounts_password_rejected_unchanged
import com.nothomealone.resources.accounts_sign_in_methods_cancel
import com.nothomealone.resources.accounts_sign_in_methods_password_change
import com.nothomealone.resources.accounts_sign_in_methods_password_change_title
import com.nothomealone.resources.accounts_sign_in_methods_password_new_label
import com.nothomealone.resources.accounts_sign_in_methods_password_others_signed_out
import com.nothomealone.resources.accounts_sign_in_methods_password_set
import com.nothomealone.resources.accounts_sign_in_methods_password_set_title
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.PasswordInput
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Change your password (design 13.5), or "Set a password" for a member with none: one field, focused, that
 * autofill offers to save as a new password, with the web's hint, and under it why the last one was
 * refused. The typed password stays here, and the sheet with it, while it is saved; it is kept out of the
 * activity's saved state and cleared once the sheet is off screen.
 */
@Composable
internal fun PasswordSheet(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.Password,
    actions: SignInMethodsOverlayActions,
    onDismissed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val password = remember { TextFieldState() }
    BottomSheet(
        state = state,
        onDismiss = {
            password.clearText()
            onDismissed()
        },
        title = stringResource(if (sheet.setting) SET_TITLE else CHANGE_TITLE),
        dismissable = !sheet.saving,
        modifier = Modifier.testTag("password-sheet"),
        footer = {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Button(
                    text = stringResource(Res.string.accounts_sign_in_methods_cancel),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Ghost,
                    enabled = !sheet.saving,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    text = stringResource(if (sheet.setting) PASSWORD_SET else PASSWORD_CHANGE),
                    onClick = { actions.onSavePassword(password.text.toString()) },
                    loading = sheet.saving,
                    modifier = Modifier.weight(1f),
                )
            }
        },
    ) {
        PasswordBody(state, sheet, password, actions)
    }
}

@Composable
private fun PasswordBody(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.Password,
    password: TextFieldState,
    actions: SignInMethodsOverlayActions,
) {
    val focus = remember { FocusRequester() }
    val onEdited by rememberUpdatedState(actions.onPasswordEdited)
    // Focused once the sheet is up, after the sheet takes focus for Back, so the keyboard and autofill come at once.
    LaunchedEffect(state) {
        snapshotFlow { state.currentValue != BottomSheetValue.Hidden }.first { it }
        withFrameNanos { }
        focus.requestFocus()
    }
    LaunchedEffect(password) {
        snapshotFlow { password.text.toString() }.drop(1).collect { onEdited() }
    }
    val error =
        sheet.rejections
            .sortedBy { it.ordinal }
            .map { stringResource(it.message) }
            .takeIf { it.isNotEmpty() }
            ?.joinToString(" ")
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2)) {
        Field(
            label = stringResource(Res.string.accounts_sign_in_methods_password_new_label),
            hint =
                stringResource(Res.string.accounts_password_hint) + " " +
                    stringResource(Res.string.accounts_sign_in_methods_password_others_signed_out),
            error = error,
        ) {
            PasswordInput(
                state = password,
                field = it,
                currentPassword = false,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                onKeyboardAction = { actions.onSavePassword(password.text.toString()) },
                modifier = Modifier.focusRequester(focus).testTag("new-password"),
            )
        }
    }
}

/** The web's `passwordRejected` text for each reason. */
private val PasswordRejection.message: StringResource
    get() =
        when (this) {
            PasswordRejection.TooShort -> Res.string.accounts_password_rejected_too_short
            PasswordRejection.TooLong -> Res.string.accounts_password_rejected_too_long
            PasswordRejection.Breached -> Res.string.accounts_password_rejected_breached
            PasswordRejection.Unchanged -> Res.string.accounts_password_rejected_unchanged
        }

private val SET_TITLE = Res.string.accounts_sign_in_methods_password_set_title
private val CHANGE_TITLE = Res.string.accounts_sign_in_methods_password_change_title
private val PASSWORD_SET = Res.string.accounts_sign_in_methods_password_set
private val PASSWORD_CHANGE = Res.string.accounts_sign_in_methods_password_change
