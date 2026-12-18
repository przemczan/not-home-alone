package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sign_in_methods_mobile_remove_passkey
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_hint
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_invalid
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_label
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_rename_dialog_save
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_rename_dialog_title
import com.nothomealone.settings.signinmethods.data.SECOND_FACTOR_NAME_MAX_LENGTH
import com.nothomealone.settings.signinmethods.data.isValidSecondFactorName
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.first
import org.jetbrains.compose.resources.stringResource

/**
 * A passkey's sheet (design 13.11): its name, focused, to change with "Save name", and "Remove passkey" at
 * the footer's other end, which closes the sheet for the dialog that asks first (13.12).
 */
@Composable
internal fun PasskeySheet(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.Passkey,
    actions: SignInMethodsOverlayActions,
    onDismissed: () -> Unit,
) {
    val name = rememberHeldTextFieldState(sheet.name, actions.onPasskeyNameChanged)
    BottomSheet(
        state = state,
        onDismiss = onDismissed,
        title = stringResource(Res.string.accounts_sign_in_methods_passkeys_rename_dialog_title),
        dismissable = !sheet.saving,
        modifier = Modifier.testTag("passkey-sheet"),
        footer = {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Button(
                    text = stringResource(Res.string.accounts_sign_in_methods_mobile_remove_passkey),
                    onClick = { actions.onRemovePasskey(sheet.passkey) },
                    variant = ButtonVariant.DangerGhost,
                    enabled = !sheet.saving,
                )
                Spacer(modifier = Modifier.weight(1f))
                Button(
                    text = stringResource(Res.string.accounts_sign_in_methods_passkeys_rename_dialog_save),
                    onClick = actions.onSavePasskeyName,
                    enabled = sheet.canSave || sheet.saving,
                    loading = sheet.saving,
                )
            }
        },
    ) {
        val focus = remember { FocusRequester() }
        LaunchedEffect(state) {
            snapshotFlow { state.currentValue != BottomSheetValue.Hidden }.first { it }
            withFrameNanos { }
            focus.requestFocus()
        }
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            val invalid = !isValidSecondFactorName(sheet.name)
            Field(
                label = stringResource(Res.string.accounts_sign_in_methods_passkeys_name_label),
                hint = stringResource(Res.string.accounts_sign_in_methods_passkeys_name_hint, SECOND_FACTOR_NAME_MAX_LENGTH),
                error =
                    if (invalid) {
                        stringResource(
                            Res.string.accounts_sign_in_methods_passkeys_name_invalid,
                            SECOND_FACTOR_NAME_MAX_LENGTH,
                        )
                    } else {
                        null
                    },
            ) {
                Input(
                    state = name,
                    field = it,
                    inputTransformation = remember { InputTransformation.maxLength(SECOND_FACTOR_NAME_MAX_LENGTH) },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    onKeyboardAction = { if (sheet.canSave) actions.onSavePasskeyName() },
                    modifier = Modifier.focusRequester(focus).testTag("passkey-name"),
                )
            }
        }
    }
}
