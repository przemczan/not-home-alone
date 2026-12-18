package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_last_body
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_cancel
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_remove
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_password_remove
import com.nothomealone.resources.accounts_sign_in_methods_password_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_password_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_regenerate_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_regenerate_dialog_confirm
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_regenerate_dialog_title
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * The dialog that asks before a change on Sign-in methods, in the web's words for its target: removing a
 * passkey (13.12), an authenticator app (13.10), the password, unlinking a sign-in, or making new recovery
 * codes (13.10), the one change that isn't destructive. While the change is made the confirming button
 * spins, and Cancel and Back wait for it.
 */
@Composable
internal fun ConfirmRemoveDialog(
    dialog: SignInMethodsOverlay.Confirm?,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    // The dialog keeps its words while it fades away.
    var drawn by remember { mutableStateOf(dialog) }
    dialog?.let { drawn = it }
    val shown = drawn ?: return
    val words = shown.target.words()
    Dialog(
        visible = dialog != null,
        title = words.title,
        onDismissRequest = onDismiss,
        modifier = Modifier.testTag("confirm-dialog"),
    ) {
        Text(
            text = words.body,
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space5),
        )
        DialogButtons {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_cancel),
                onClick = onDismiss,
                variant = ButtonVariant.Ghost,
                enabled = !shown.working,
            )
            Button(
                text = words.confirm,
                onClick = onConfirm,
                variant = if (words.destructive) ButtonVariant.Danger else ButtonVariant.Primary,
                loading = shown.working,
            )
        }
    }
}

private class ConfirmWords(
    val title: String,
    val body: String,
    val confirm: String,
    val destructive: Boolean = true,
)

@Composable
private fun ConfirmTarget.words(): ConfirmWords =
    when (this) {
        is ConfirmTarget.Passkey -> {
            ConfirmWords(
                title = stringResource(Res.string.accounts_sign_in_methods_passkeys_remove_dialog_title, passkey.name),
                body = stringResource(Res.string.accounts_sign_in_methods_passkeys_remove_dialog_body),
                confirm = stringResource(Res.string.accounts_sign_in_methods_passkeys_remove),
            )
        }

        is ConfirmTarget.AuthenticatorApp -> {
            ConfirmWords(
                title = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_title, app.name),
                body =
                    stringResource(
                        if (turnsSecondStepOff) {
                            Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_last_body
                        } else {
                            Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_body
                        },
                    ),
                confirm = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_remove),
            )
        }

        ConfirmTarget.Password -> {
            ConfirmWords(
                title = stringResource(Res.string.accounts_sign_in_methods_password_remove_dialog_title),
                body = stringResource(Res.string.accounts_sign_in_methods_password_remove_dialog_body),
                confirm = stringResource(Res.string.accounts_sign_in_methods_password_remove),
            )
        }

        is ConfirmTarget.LinkedSignIn -> {
            ConfirmWords(
                title = stringResource(Res.string.accounts_sign_in_methods_linked_unlink_dialog_title, link.providerName),
                body = stringResource(Res.string.accounts_sign_in_methods_linked_unlink_dialog_body),
                confirm = stringResource(Res.string.accounts_sign_in_methods_linked_unlink),
            )
        }

        ConfirmTarget.NewRecoveryCodes -> {
            ConfirmWords(
                title = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_regenerate_dialog_title),
                body = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_regenerate_dialog_body),
                confirm = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_regenerate_dialog_confirm),
                destructive = false,
            )
        }
    }
