package com.nothomealone.shell.confirm

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_confirm_sign_in_body
import com.nothomealone.resources.common_confirm_sign_in_confirm
import com.nothomealone.resources.common_confirm_sign_in_mobile_confirm_on_web
import com.nothomealone.resources.common_confirm_sign_in_mobile_continue_on_web
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_account
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_family
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_members
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_modules
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_server
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_sign_in_methods
import com.nothomealone.resources.common_confirm_sign_in_mobile_doing_update_branch
import com.nothomealone.resources.common_confirm_sign_in_mobile_no_password_body
import com.nothomealone.resources.common_confirm_sign_in_passkey_body
import com.nothomealone.resources.common_confirm_sign_in_password
import com.nothomealone.resources.common_confirm_sign_in_password_required
import com.nothomealone.resources.common_confirm_sign_in_sso_title
import com.nothomealone.resources.common_confirm_sign_in_with_passkey
import com.nothomealone.resources.common_confirm_sign_in_wrong_password
import com.nothomealone.resources.common_errors_busy
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_errors_rate_limited
import com.nothomealone.resources.common_passkeys_not_accepted
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * Confirm it's you, drawn once by the signed-in shell over whatever screen shows, with a dock of its own: it opens while a
 * write run through [RecentSignIn.run] waits for the member, and closes once they answer. A swipe down, a tap outside,
 * the cross and Back cancel the waiting writes.
 */
@Composable
fun ConfirmItsYouHost(recentSignIn: RecentSignIn = koinInject()) {
    val prompt by recentSignIn.prompt.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // Not saveable, so the password never goes into the activity's saved state.
    val password = remember { TextFieldState() }
    // The panel keeps showing the last prompt while it sinks after the answer.
    var drawn by remember { mutableStateOf<ConfirmPrompt?>(null) }
    var open by remember { mutableStateOf(false) }
    // Each opening is a panel of its own, also one asked for while the last still sinks.
    var opening by remember { mutableIntStateOf(0) }
    LaunchedEffect(prompt) {
        if (prompt != null && !open) opening++
        if ((prompt != null) != open) password.clearText()
        open = prompt != null
        prompt?.let { drawn = it }
    }
    LaunchedEffect(password) {
        // Clearing the field after a wrong password isn't an edit: its error stays until the member types.
        snapshotFlow { password.text.toString() }.filter { it.isNotEmpty() }.collect { recentSignIn.passwordEdited() }
    }
    val shown = drawn ?: return
    val actions =
        remember(recentSignIn) {
            ConfirmItsYouActions(
                onConfirm = {
                    scope.launch {
                        recentSignIn.confirm(password.text.toString())
                        if (recentSignIn.prompt.value?.error == ConfirmError.WrongPassword) password.clearText()
                    }
                },
                onUsePasskey = { scope.launch { recentSignIn.confirmWithPasskey() } },
                onContinueOnWeb = { scope.launch { recentSignIn.continueOnWeb() } },
                onClose = { scope.launch { recentSignIn.cancel() } },
            )
        }
    key(opening) {
        PanelOverScreen(panel = confirmItsYouPanel(shown, password, actions), open = open, onGone = { drawn = null })
    }
}

/** What the panel's buttons do; [onClose] follows the cross, Back, a swipe down and a tap outside. */
internal class ConfirmItsYouActions(
    val onConfirm: () -> Unit = {},
    val onUsePasskey: () -> Unit = {},
    val onContinueOnWeb: () -> Unit = {},
    val onClose: () -> Unit = {},
)

/**
 * The question as drawn, with what the member is doing under its title when that is known. One with a password types it,
 * or picks another way they have; one without uses their passkey, or goes on on the web. While one way is checked the
 * others wait, and the cross still closes it.
 */
@Composable
internal fun confirmItsYouPanel(
    prompt: ConfirmPrompt,
    password: TextFieldState,
    actions: ConfirmItsYouActions,
): DockPanel {
    val title = stringResource(Res.string.common_confirm_sign_in_sso_title)
    return DockPanel(
        key = "confirm-its-you",
        title = title,
        onClose = actions.onClose,
        row = { ConfirmRow(prompt, actions) },
    ) {
        PanelTitle(title, supporting = prompt.act?.let { stringResource(it.text) })
        if (prompt.hasPassword) {
            if (prompt.act == null) PanelText(stringResource(Res.string.common_confirm_sign_in_body))
            PasswordField(prompt, password, actions.onConfirm)
        } else {
            PanelText(
                stringResource(
                    if (prompt.passkey) {
                        Res.string.common_confirm_sign_in_passkey_body
                    } else {
                        Res.string.common_confirm_sign_in_mobile_no_password_body
                    },
                ),
            )
        }
        prompt.error?.text?.let { PanelError(stringResource(it)) }
    }
}

@Composable
private fun PasswordField(
    prompt: ConfirmPrompt,
    password: TextFieldState,
    onConfirm: () -> Unit,
) = LineField(
    state = password,
    label = stringResource(Res.string.common_confirm_sign_in_password),
    placeholder = stringResource(Res.string.common_confirm_sign_in_password),
    kind = LineFieldKind.CurrentPassword,
    error =
        when (prompt.error) {
            ConfirmError.WrongPassword -> stringResource(Res.string.common_confirm_sign_in_wrong_password)
            ConfirmError.PasswordRequired -> stringResource(Res.string.common_confirm_sign_in_password_required)
            else -> null
        },
    focusOnOpen = true,
    onDone = onConfirm,
)

/** The first way the member has as the wide button, and the others in grey above it. */
@Composable
private fun ConfirmRow(
    prompt: ConfirmPrompt,
    actions: ConfirmItsYouActions,
) {
    val busy = prompt.confirming != null
    val usePasskey = stringResource(Res.string.common_confirm_sign_in_with_passkey)
    val continueOnWeb = stringResource(Res.string.common_confirm_sign_in_mobile_continue_on_web)
    when {
        prompt.hasPassword -> {
            val onWeb = stringResource(Res.string.common_confirm_sign_in_mobile_confirm_on_web)
            DockButtonRow(
                text = stringResource(Res.string.common_confirm_sign_in_confirm),
                onClick = actions.onConfirm,
                busy = busy,
                choices =
                    listOfNotNull(
                        DockChoice(usePasskey, actions.onUsePasskey).takeIf { prompt.passkey },
                        DockChoice(onWeb, actions.onContinueOnWeb).takeIf { prompt.otherWays },
                    ),
            )
        }

        prompt.passkey -> {
            DockButtonRow(
                text = usePasskey,
                onClick = actions.onUsePasskey,
                icon = Res.drawable.ic_fingerprint_pattern,
                busy = busy,
                choices = listOfNotNull(DockChoice(continueOnWeb, actions.onContinueOnWeb).takeIf { prompt.otherWays }),
            )
        }

        else -> {
            DockButtonRow(
                text = continueOnWeb,
                onClick = actions.onContinueOnWeb,
                icon = Res.drawable.ic_external_link,
                busy = busy,
            )
        }
    }
}

private val ConfirmedAct.text: StringResource
    get() =
        when (this) {
            ConfirmedAct.ChangingSignInMethods -> Res.string.common_confirm_sign_in_mobile_doing_sign_in_methods
            ConfirmedAct.DeletingAccount -> Res.string.common_confirm_sign_in_mobile_doing_account
            ConfirmedAct.UpdatingServer -> Res.string.common_confirm_sign_in_mobile_doing_server
            ConfirmedAct.ChangingUpdateBranch -> Res.string.common_confirm_sign_in_mobile_doing_update_branch
            ConfirmedAct.ManagingMembers -> Res.string.common_confirm_sign_in_mobile_doing_members
            ConfirmedAct.ChangingFamily -> Res.string.common_confirm_sign_in_mobile_doing_family
            ConfirmedAct.SwitchingModule -> Res.string.common_confirm_sign_in_mobile_doing_modules
        }

/** An error about the whole question, such as a refused passkey or a busy server; one about the password is its field's. */
private val ConfirmError.text: StringResource?
    get() =
        when (this) {
            ConfirmError.PasskeyFailed -> Res.string.common_passkeys_not_accepted
            ConfirmError.RateLimited -> Res.string.common_errors_rate_limited
            ConfirmError.Busy -> Res.string.common_errors_busy
            ConfirmError.Unreachable -> Res.string.common_server_unreachable
            ConfirmError.Failed -> Res.string.common_errors_generic
            ConfirmError.WrongPassword, ConfirmError.PasswordRequired -> null
        }
