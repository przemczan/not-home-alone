package com.nothomealone.profile

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.common_sign_out_confirm_cancel
import com.nothomealone.resources.common_sign_out_confirm_title
import com.nothomealone.resources.common_sign_out_confirm_unsent_changes_will_be_lost
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** Design 4.4: "Sign out?" while [unsentChanges] wait to be sent, in the web's words; hidden at 0. */
@Composable
internal fun SignOutDialog(
    unsentChanges: Int,
    onSignOut: () -> Unit,
    onStaySignedIn: () -> Unit,
) {
    Dialog(
        visible = unsentChanges > 0,
        title = stringResource(Res.string.common_sign_out_confirm_title),
        text = pluralStringResource(Res.plurals.common_sign_out_confirm_unsent_changes_will_be_lost, unsentChanges, unsentChanges),
        confirm = DialogAction(stringResource(Res.string.common_sign_out), onSignOut),
        dismiss = DialogAction(stringResource(Res.string.common_sign_out_confirm_cancel), onStaySignedIn),
        destructive = true,
    )
}
