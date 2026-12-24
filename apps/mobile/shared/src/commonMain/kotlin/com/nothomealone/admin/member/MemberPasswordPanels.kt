package com.nothomealone.admin.member

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_choose_password
import com.nothomealone.resources.accounts_member_mobile_copy_password
import com.nothomealone.resources.accounts_member_mobile_make_setup_link
import com.nothomealone.resources.accounts_member_mobile_new_password
import com.nothomealone.resources.accounts_member_mobile_new_password_text
import com.nothomealone.resources.accounts_member_mobile_one_time_password_hint
import com.nothomealone.resources.accounts_member_mobile_password_copied
import com.nothomealone.resources.accounts_member_mobile_password_copy_failed
import com.nothomealone.resources.accounts_member_mobile_set_password
import com.nothomealone.resources.accounts_member_one_time_password_title
import com.nothomealone.resources.accounts_password_rejected_breached
import com.nothomealone.resources.accounts_password_rejected_too_long
import com.nothomealone.resources.accounts_password_rejected_too_short
import com.nothomealone.resources.accounts_password_rejected_unchanged
import com.nothomealone.resources.ic_link
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.ui.components.CopyRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.rememberHeldTextFieldState
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The link is the main way, as nobody else learns the password; choosing one for the member is the other. */
@Composable
internal fun newPasswordPanel(
    uiState: MemberUiState,
    name: String,
    actions: MemberActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_member_mobile_new_password)
    return DockPanel(
        key = MemberPanel.NewPassword,
        title = title,
        onClose = onClose,
        row = {
            val choose =
                DockChoice(
                    stringResource(Res.string.accounts_member_mobile_choose_password),
                    onClick = closeThen(actions.onOneTimePassword),
                )
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_make_setup_link),
                onClick = actions.onCreateSetupLink,
                icon = Res.drawable.ic_link,
                busy = MemberWork.SetupLink in uiState.working,
                choices = listOf(choose),
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.accounts_member_mobile_new_password_text, name))
    }
}

/** A password to hand over in person: it shows as it is typed, and can be copied, as it is never shown again once set. */
@Composable
internal fun oneTimePasswordPanel(
    form: OneTimePasswordForm,
    name: String,
    actions: MemberActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_member_one_time_password_title)
    return DockPanel(
        key = "one-time-password",
        title = title,
        onClose = actions.onOneTimePasswordDismissed,
        hasUnsavedChanges = form.password.isNotEmpty() && !form.submitting,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_set_password),
                onClick = actions.onOneTimePasswordSubmitted,
                busy = form.submitting,
            )
        },
    ) {
        PanelTitle(title)
        LineField(
            state = rememberHeldTextFieldState(form.password, actions.onOneTimePasswordChange),
            label = title,
            kind = LineFieldKind.Code,
            error =
                form.shownRejections
                    .sortedBy { it.ordinal }
                    .map { stringResource(it.message) }
                    .takeIf { it.isNotEmpty() }
                    ?.joinToString(" "),
            enabled = !form.submitting,
            focusOnOpen = true,
            onDone = actions.onOneTimePasswordSubmitted,
        )
        PanelHint(stringResource(Res.string.accounts_member_mobile_one_time_password_hint, name))
        if (form.password.isNotEmpty()) {
            CopyRow(
                text = stringResource(Res.string.accounts_member_mobile_copy_password),
                copies = form.password,
                copied = stringResource(Res.string.accounts_member_mobile_password_copied),
                failed = stringResource(Res.string.accounts_member_mobile_password_copy_failed),
                secret = true,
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
