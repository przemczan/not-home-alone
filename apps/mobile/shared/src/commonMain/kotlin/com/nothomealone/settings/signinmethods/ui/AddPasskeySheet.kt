package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sign_in_methods_cancel
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_description
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_create
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_hint
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_invalid
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_label
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_waiting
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
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * "Add a passkey" (design 13.14), as the web's dialog: the new passkey's name, focused, then "Create passkey",
 * which opens the phone's passkey prompt. While the prompt is open the button waits with its spinner, saying
 * "Waiting for your device…", and the sheet stays.
 */
@Composable
internal fun AddPasskeySheet(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.AddPasskey,
    actions: SignInMethodsOverlayActions,
    onDismissed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val name = rememberHeldTextFieldState(sheet.name, actions.onAddPasskeyNameChanged)
    BottomSheet(
        state = state,
        onDismiss = onDismissed,
        title = stringResource(Res.string.accounts_sign_in_methods_passkeys_add_title),
        dismissable = !sheet.adding,
        modifier = Modifier.testTag("add-passkey-sheet"),
        footer = {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Button(
                    text = stringResource(Res.string.accounts_sign_in_methods_cancel),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Ghost,
                    enabled = !sheet.adding,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    text =
                        stringResource(
                            if (sheet.adding) {
                                Res.string.accounts_sign_in_methods_passkeys_waiting
                            } else {
                                Res.string.accounts_sign_in_methods_passkeys_create
                            },
                        ),
                    onClick = actions.onCreatePasskey,
                    enabled = sheet.canAdd || sheet.adding,
                    loading = sheet.adding,
                    modifier = Modifier.weight(1f),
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
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text = stringResource(Res.string.accounts_sign_in_methods_passkeys_add_description),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            val invalid = !isValidSecondFactorName(sheet.name)
            Field(
                label = stringResource(Res.string.accounts_sign_in_methods_passkeys_name_label),
                hint = stringResource(Res.string.accounts_sign_in_methods_passkeys_name_hint, SECOND_FACTOR_NAME_MAX_LENGTH),
                error =
                    if (invalid) {
                        stringResource(Res.string.accounts_sign_in_methods_passkeys_name_invalid, SECOND_FACTOR_NAME_MAX_LENGTH)
                    } else {
                        null
                    },
            ) {
                Input(
                    state = name,
                    field = it,
                    enabled = !sheet.adding,
                    inputTransformation = remember { InputTransformation.maxLength(SECOND_FACTOR_NAME_MAX_LENGTH) },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    onKeyboardAction = { if (sheet.canAdd) actions.onCreatePasskey() },
                    modifier = Modifier.focusRequester(focus).testTag("add-passkey-name"),
                )
            }
        }
    }
}
