package com.nothomealone.shell.confirm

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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_confirm_sign_in_body
import com.nothomealone.resources.common_confirm_sign_in_cancel
import com.nothomealone.resources.common_confirm_sign_in_confirm
import com.nothomealone.resources.common_confirm_sign_in_mobile_confirm_on_web
import com.nothomealone.resources.common_confirm_sign_in_mobile_continue_on_web
import com.nothomealone.resources.common_confirm_sign_in_mobile_no_password_body
import com.nothomealone.resources.common_confirm_sign_in_passkey_body
import com.nothomealone.resources.common_confirm_sign_in_password
import com.nothomealone.resources.common_confirm_sign_in_password_required
import com.nothomealone.resources.common_confirm_sign_in_sso_title
import com.nothomealone.resources.common_confirm_sign_in_title
import com.nothomealone.resources.common_confirm_sign_in_with_passkey
import com.nothomealone.resources.common_confirm_sign_in_wrong_password
import com.nothomealone.resources.common_errors_busy
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_errors_rate_limited
import com.nothomealone.resources.common_passkeys_not_accepted
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_globe
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.IconTile
import com.nothomealone.ui.components.PasswordInput
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Confirm it's you (design 13.6 and 13.7), drawn once by the signed-in shell over whatever screen shows: it
 * opens while a write run through [RecentSignIn.run] waits for the member, and closes once they answer.
 * A swipe down, a tap on the scrim, the close button and Back cancel the waiting writes.
 */
@Composable
fun ConfirmItsYouHost(
    recentSignIn: RecentSignIn = koinInject(),
    sheet: BottomSheetState = rememberBottomSheetState(),
) {
    val prompt by recentSignIn.prompt.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // Not saveable, so the password never goes into the activity's saved state; it is cleared once the sheet is gone.
    val password = remember { TextFieldState() }
    // The sheet keeps showing the last prompt while it slides away after the answer.
    var drawn by remember { mutableStateOf<ConfirmPrompt?>(null) }
    prompt?.let { drawn = it }
    LaunchedEffect(prompt == null) {
        if (prompt != null) {
            password.clearText()
            sheet.show()
        } else {
            sheet.hide()
        }
    }
    LaunchedEffect(password) {
        // Clearing the field after a wrong password isn't an edit: its error stays until the member types.
        snapshotFlow { password.text.toString() }.filter { it.isNotEmpty() }.collect { recentSignIn.passwordEdited() }
    }
    drawn?.let { shown ->
        ConfirmItsYouSheet(
            state = sheet,
            prompt = shown,
            password = password,
            actions =
                ConfirmItsYouActions(
                    onConfirm = {
                        scope.launch {
                            recentSignIn.confirm(password.text.toString())
                            if (recentSignIn.prompt.value?.error == ConfirmError.WrongPassword) password.clearText()
                        }
                    },
                    onUsePasskey = { scope.launch { recentSignIn.confirmWithPasskey() } },
                    onContinueOnWeb = { scope.launch { recentSignIn.continueOnWeb() } },
                    onCancel = { scope.launch { sheet.hide() } },
                    // However it closed: after an answer this cancels nothing, not even a write whose own prompt is
                    // still on its way (see RecentSignIn.cancel).
                    onDismiss = {
                        password.clearText()
                        scope.launch { recentSignIn.cancel() }
                    },
                ),
        )
    }
}

/** What the sheet's buttons do; [onDismiss] follows any close, once the sheet is off screen. */
internal class ConfirmItsYouActions(
    val onConfirm: () -> Unit = {},
    val onUsePasskey: () -> Unit = {},
    val onContinueOnWeb: () -> Unit = {},
    val onCancel: () -> Unit = {},
    val onDismiss: () -> Unit = {},
)

/**
 * The sheet as drawn: for a member with a password (13.6), the password with its error under it and
 * Cancel beside Confirm, "Use a passkey" when the app can use one, and "Confirm on the web instead" when
 * the web has another way; for one without (13.7), "Use a passkey" over "Continue on the web" when the web
 * has another way, else why the web, then "Continue on the web"; Cancel last. While one way is checked,
 * its button shows it and the other ways wait.
 */
@Composable
internal fun ConfirmItsYouSheet(
    state: BottomSheetState,
    prompt: ConfirmPrompt,
    password: TextFieldState,
    actions: ConfirmItsYouActions,
) {
    BottomSheet(
        state = state,
        onDismiss = actions.onDismiss,
        title =
            stringResource(
                if (prompt.hasPassword) Res.string.common_confirm_sign_in_title else Res.string.common_confirm_sign_in_sso_title,
            ),
        footer = {
            if (prompt.hasPassword) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    Button(
                        text = stringResource(Res.string.common_confirm_sign_in_cancel),
                        onClick = actions.onCancel,
                        variant = ButtonVariant.Ghost,
                        modifier = Modifier.weight(1f),
                    )
                    Button(
                        text = stringResource(Res.string.common_confirm_sign_in_confirm),
                        onClick = actions.onConfirm,
                        enabled = prompt.confirming != ConfirmWay.Passkey,
                        loading = prompt.confirming == ConfirmWay.Password,
                        modifier = Modifier.weight(1f),
                    )
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                    if (prompt.passkey) {
                        Button(
                            text = stringResource(Res.string.common_confirm_sign_in_with_passkey),
                            onClick = actions.onUsePasskey,
                            leadingIcon = Res.drawable.ic_fingerprint_pattern,
                            loading = prompt.confirming == ConfirmWay.Passkey,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (!prompt.passkey || prompt.otherWays) {
                        Button(
                            text = stringResource(Res.string.common_confirm_sign_in_mobile_continue_on_web),
                            onClick = actions.onContinueOnWeb,
                            variant = if (prompt.passkey) ButtonVariant.Secondary else ButtonVariant.Primary,
                            enabled = prompt.confirming == null,
                            trailingIcon = Res.drawable.ic_external_link,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Button(
                        text = stringResource(Res.string.common_confirm_sign_in_cancel),
                        onClick = actions.onCancel,
                        variant = ButtonVariant.Ghost,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
    ) {
        if (prompt.hasPassword) {
            PasswordBody(state, prompt, password, actions)
        } else {
            NoPasswordBody(prompt)
        }
    }
}

@Composable
private fun PasswordBody(
    state: BottomSheetState,
    prompt: ConfirmPrompt,
    password: TextFieldState,
    actions: ConfirmItsYouActions,
) {
    val focus = remember { FocusRequester() }
    // The field is focused once the sheet is up, after the sheet takes focus for Back, so autofill offers
    // the saved password at once.
    LaunchedEffect(state) {
        snapshotFlow { state.currentValue != BottomSheetValue.Hidden }.first { it }
        withFrameNanos { }
        focus.requestFocus()
    }
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Text(
            text = stringResource(Res.string.common_confirm_sign_in_body),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
        )
        val fieldError =
            when (prompt.error) {
                ConfirmError.WrongPassword -> stringResource(Res.string.common_confirm_sign_in_wrong_password)
                ConfirmError.PasswordRequired -> stringResource(Res.string.common_confirm_sign_in_password_required)
                else -> null
            }
        Field(label = stringResource(Res.string.common_confirm_sign_in_password), error = fieldError) {
            PasswordInput(
                state = password,
                field = it,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                onKeyboardAction = { actions.onConfirm() },
                modifier = Modifier.focusRequester(focus),
            )
        }
        FormError(prompt.error)
        if (prompt.passkey) {
            Button(
                text = stringResource(Res.string.common_confirm_sign_in_with_passkey),
                onClick = actions.onUsePasskey,
                variant = ButtonVariant.Secondary,
                enabled = prompt.confirming != ConfirmWay.Password,
                leadingIcon = Res.drawable.ic_fingerprint_pattern,
                loading = prompt.confirming == ConfirmWay.Passkey,
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (prompt.otherWays) {
            Button(
                text = stringResource(Res.string.common_confirm_sign_in_mobile_confirm_on_web),
                onClick = actions.onContinueOnWeb,
                variant = ButtonVariant.Ghost,
                enabled = prompt.confirming == null,
                trailingIcon = Res.drawable.ic_external_link,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Why the web, or with a passkey the app can use, why the passkey and what refused it. */
@Composable
private fun NoPasswordBody(prompt: ConfirmPrompt) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.Top,
        ) {
            IconTile(icon = if (prompt.passkey) Res.drawable.ic_fingerprint_pattern else Res.drawable.ic_globe, accent = true)
            Text(
                text =
                    stringResource(
                        if (prompt.passkey) {
                            Res.string.common_confirm_sign_in_passkey_body
                        } else {
                            Res.string.common_confirm_sign_in_mobile_no_password_body
                        },
                    ),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.weight(1f),
            )
        }
        FormError(prompt.error)
    }
}

/** An error about the whole sheet rather than the password, such as a refused passkey or a busy server. */
@Composable
private fun FormError(error: ConfirmError?) {
    val text =
        when (error) {
            ConfirmError.PasskeyFailed -> Res.string.common_passkeys_not_accepted
            ConfirmError.RateLimited -> Res.string.common_errors_rate_limited
            ConfirmError.Busy -> Res.string.common_errors_busy
            ConfirmError.Unreachable -> Res.string.common_server_unreachable
            ConfirmError.Failed -> Res.string.common_errors_generic
            ConfirmError.WrongPassword, ConfirmError.PasswordRequired, null -> null
        }
    text?.let { Alert(text = stringResource(it), variant = AlertVariant.Danger, modifier = Modifier.fillMaxWidth()) }
}
