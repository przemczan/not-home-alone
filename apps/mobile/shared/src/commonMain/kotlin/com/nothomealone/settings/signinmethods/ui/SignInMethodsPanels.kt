package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_password_hint
import com.nothomealone.resources.accounts_password_rejected_breached
import com.nothomealone.resources.accounts_password_rejected_too_long
import com.nothomealone.resources.accounts_password_rejected_too_short
import com.nothomealone.resources.accounts_password_rejected_unchanged
import com.nothomealone.resources.accounts_profile_mobile_name_save
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_default_name
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_last_body
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_last_for_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_linked_at
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_admin
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_admin_action
import com.nothomealone.resources.accounts_sign_in_methods_linked_no_provider_member
import com.nothomealone.resources.accounts_sign_in_methods_linked_only_method
import com.nothomealone.resources.accounts_sign_in_methods_linked_provider_disabled_note
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_mobile_account
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_way
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_way_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_app_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_app_added
import com.nothomealone.resources.accounts_sign_in_methods_mobile_change_password
import com.nothomealone.resources.accounts_sign_in_methods_mobile_link_on_web
import com.nothomealone.resources.accounts_sign_in_methods_mobile_make_passkey
import com.nothomealone.resources.accounts_sign_in_methods_mobile_name_passkey
import com.nothomealone.resources.accounts_sign_in_methods_mobile_name_passkey_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_others_signed_out
import com.nothomealone.resources.accounts_sign_in_methods_mobile_passkey_added
import com.nothomealone.resources.accounts_sign_in_methods_mobile_remove_app
import com.nothomealone.resources.accounts_sign_in_methods_mobile_remove_passkey
import com.nothomealone.resources.accounts_sign_in_methods_mobile_remove_password
import com.nothomealone.resources.accounts_sign_in_methods_mobile_save_password
import com.nothomealone.resources.accounts_sign_in_methods_mobile_unlink_account
import com.nothomealone.resources.accounts_sign_in_methods_mobile_with_username
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_description
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_default_name
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_invalid
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_name_label
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_only_method
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_rename
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_rename_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_waiting
import com.nothomealone.resources.accounts_sign_in_methods_password_new_label
import com.nothomealone.resources.accounts_sign_in_methods_password_only_method
import com.nothomealone.resources.accounts_sign_in_methods_password_remove_dialog_body
import com.nothomealone.resources.accounts_sign_in_methods_password_remove_dialog_title
import com.nothomealone.resources.accounts_sign_in_methods_password_set_title
import com.nothomealone.resources.accounts_sign_in_methods_password_title
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_none
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_link_2_off
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_rectangle_ellipsis
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayText
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.settings.signinmethods.data.SECOND_FACTOR_NAME_MAX_LENGTH
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.isValidSecondFactorName
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberHeldTextFieldState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.drop
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What is open from the dock of Sign-in methods; [methods] is null until they loaded. */
@Composable
internal fun signInMethodsPanel(
    uiState: SignInMethodsUiState,
    methods: SignInMethods?,
    actions: SignInMethodsActions,
    clock: PhoneClock,
): DockPanel? {
    val codes = methods?.recoveryCodes as? RecoveryCodesState.Available
    return when (val open = uiState.overlay) {
        null -> null
        SignInMethodsOverlay.AddMethod -> methods?.let { addMethodPanel(uiState, it, actions) }
        is SignInMethodsOverlay.Method -> methods?.let { methodPanel(open.method, it, actions, clock) }
        is SignInMethodsOverlay.Confirm -> removeQuestion(open, actions)
        is SignInMethodsOverlay.AddPasskey -> addPasskeyPanel(open, actions)
        is SignInMethodsOverlay.RenamePasskey -> renamePasskeyPanel(open, actions)
        is SignInMethodsOverlay.Password -> passwordPanel(open, actions)
        is SignInMethodsOverlay.AddAuthenticatorApp -> authenticatorAppPanel(open, actions)
        is SignInMethodsOverlay.RecoveryCodes -> recoveryCodesPanel(open.codes, actions)
        is SignInMethodsOverlay.RecoveryCodesLeft -> codes?.let { recoveryCodesLeftPanel(it, open.making, actions) }
    }
}

/**
 * Every way the member can add, a passkey first; those with an arrow out are added on the web. What a way opens shows once
 * this panel closed, over it again, so Back returns here.
 */
@Composable
private fun addMethodPanel(
    uiState: SignInMethodsUiState,
    methods: SignInMethods,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_mobile_add_way)
    val passkeyName = stringResource(Res.string.accounts_sign_in_methods_passkeys_default_name)
    val appName = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_default_name)
    return DockPanel(
        key = "add-method",
        title = title,
        onClose = actions.onDismiss,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_passkeys_add_title),
                onClick =
                    closeThen {
                        // Without passkeys in the app this leaves for the web, with no panel to go back from.
                        if (uiState.passkeysInApp) actions.onAddMethod()
                        actions.onAddPasskey(passkeyName)
                    },
                icon = passkeyIcon(uiState.passkeysInApp),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_add_way_about))
        if (!methods.hasPassword) {
            OptionRow(
                text = stringResource(Res.string.accounts_sign_in_methods_password_set_title),
                icon = Res.drawable.ic_rectangle_ellipsis,
                supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_with_username),
                trailing = { RowArrow() },
                onClick =
                    closeThen {
                        actions.onAddMethod()
                        actions.onChangePassword()
                    },
            )
        }
        OptionRow(
            text = appName,
            icon = Res.drawable.ic_smartphone,
            supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_app_about),
            enabled = !uiState.startingAuthenticatorApp,
            trailing = { if (uiState.startingAuthenticatorApp) Spinner() else RowArrow() },
            onClick = closeThen { actions.onAddAuthenticatorApp(appName) },
        )
        uiState.providersToLink.forEach { provider ->
            OptionRow(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_account, provider.name),
                icon = Res.drawable.ic_link,
                supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_link_on_web),
                trailing = { ArrowOut() },
                onClick = closeThen { actions.onLinkProvider(provider) },
            )
        }
        if (uiState.noProvider) NoProvider(uiState.isAdmin, actions.onSetUpProvider)
        if (methods.recoveryCodes == RecoveryCodesState.NotNeeded) {
            PanelHint(stringResource(Res.string.accounts_sign_in_methods_recovery_codes_none))
        }
    }
}

/** The family's server has no accounts to link: an admin sets a provider up on the web, anyone else asks an admin. */
@Composable
private fun NoProvider(
    isAdmin: Boolean,
    onSetUp: () -> Unit,
) {
    if (isAdmin) {
        OptionRow(
            text = stringResource(Res.string.accounts_sign_in_methods_linked_no_provider_admin_action),
            icon = Res.drawable.ic_link,
            supporting = stringResource(Res.string.accounts_sign_in_methods_linked_no_provider_admin),
            trailing = { ArrowOut() },
            onClick = closeThen(onSetUp),
        )
    } else {
        PanelHint(stringResource(Res.string.accounts_sign_in_methods_linked_no_provider_member))
    }
}

@Composable
private fun ArrowOut() =
    Icon(
        icon = Res.drawable.ic_external_link,
        contentDescription = null,
        size = NhaSpacing.space5,
        tint = NhaTheme.colors.subtleForeground,
    )

/**
 * One of the [methods]: what it is, what can be changed, and removing it, or why it must stay. What it opens shows once
 * this panel closed, over it again, so Back returns here.
 */
@Composable
private fun methodPanel(
    method: SignInMethod,
    methods: SignInMethods,
    actions: SignInMethodsActions,
    clock: PhoneClock,
): DockPanel {
    val title = methodName(method)
    val removable = methods.canRemove(method)
    val changes = method is SignInMethod.Passkey || method == SignInMethod.Password
    return DockPanel(
        key = method,
        title = title,
        onClose = actions.onDismiss,
        row = if (changes || removable) ({ MethodRow(method, actions) }) else null,
    ) {
        PanelTitle(title, supporting = methodAbout(method, clock))
        if (method is SignInMethod.LinkedAccount) {
            method.link.email?.let { PanelText(it) }
            PanelHint(
                if (method.link.providerEnabled) {
                    usedText(method.link.lastUsedAt, clock)
                } else {
                    stringResource(Res.string.accounts_sign_in_methods_linked_provider_disabled_note)
                },
            )
        }
        if (method is SignInMethod.AuthenticatorApp) PanelHint(usedText(method.app.lastUsedAt, clock))
        when {
            !removable -> {
                PanelHint(stringResource(keptText(method, methods)))
            }

            changes -> {
                OptionRow(
                    text = stringResource(removeText(method)),
                    icon = Res.drawable.ic_trash_2,
                    destructive = true,
                    onClick = closeThenOver(method, actions) { actions.onRemove(method) },
                )
            }
        }
    }
}

/** Closes [method]'s panel, then does [act] over it, so what that opens goes back to it. */
@Composable
private fun closeThenOver(
    method: SignInMethod,
    actions: SignInMethodsActions,
    act: () -> Unit,
): () -> Unit =
    closeThen {
        actions.onOpen(method)
        act()
    }

/** Changing it as the wide button, or removing it where nothing can be changed. */
@Composable
private fun MethodRow(
    method: SignInMethod,
    actions: SignInMethodsActions,
) = when (method) {
    is SignInMethod.Passkey -> {
        DockButtonRow(
            text = stringResource(Res.string.accounts_sign_in_methods_passkeys_rename),
            onClick = closeThenOver(method, actions) { actions.onRenamePasskey(method.passkey) },
            icon = Res.drawable.ic_pencil,
            main = false,
        )
    }

    SignInMethod.Password -> {
        DockButtonRow(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_change_password),
            onClick = closeThenOver(method, actions, actions.onChangePassword),
            icon = Res.drawable.ic_pencil,
            main = false,
        )
    }

    is SignInMethod.AuthenticatorApp, is SignInMethod.LinkedAccount -> {
        DockButtonRow(
            text = stringResource(removeText(method)),
            onClick = closeThenOver(method, actions) { actions.onRemove(method) },
            icon = if (method is SignInMethod.LinkedAccount) Res.drawable.ic_link_2_off else Res.drawable.ic_trash_2,
            destructive = true,
        )
    }
}

@Composable
private fun methodName(method: SignInMethod): String =
    when (method) {
        is SignInMethod.Passkey -> method.passkey.name
        is SignInMethod.AuthenticatorApp -> method.app.name
        SignInMethod.Password -> stringResource(Res.string.accounts_sign_in_methods_password_title)
        is SignInMethod.LinkedAccount -> method.link.providerName
    }

@Composable
private fun methodAbout(
    method: SignInMethod,
    clock: PhoneClock,
): String =
    when (method) {
        is SignInMethod.Passkey -> {
            stringResource(Res.string.accounts_sign_in_methods_mobile_passkey_added, dayText(method.passkey.createdAt, clock))
        }

        is SignInMethod.AuthenticatorApp -> {
            stringResource(Res.string.accounts_sign_in_methods_mobile_app_added, dayText(method.app.createdAt, clock))
        }

        SignInMethod.Password -> {
            stringResource(Res.string.accounts_sign_in_methods_mobile_with_username)
        }

        is SignInMethod.LinkedAccount -> {
            stringResource(Res.string.accounts_sign_in_methods_linked_linked_at, dayText(method.link.createdAt, clock))
        }
    }

private fun removeText(method: SignInMethod): StringResource =
    when (method) {
        is SignInMethod.Passkey -> Res.string.accounts_sign_in_methods_mobile_remove_passkey
        is SignInMethod.AuthenticatorApp -> Res.string.accounts_sign_in_methods_mobile_remove_app
        SignInMethod.Password -> Res.string.accounts_sign_in_methods_mobile_remove_password
        is SignInMethod.LinkedAccount -> Res.string.accounts_sign_in_methods_mobile_unlink_account
    }

/** Why [method] can't be removed: it is the only way in, or an admin's last second factor. */
private fun keptText(
    method: SignInMethod,
    methods: SignInMethods,
): StringResource =
    if (method is SignInMethod.AuthenticatorApp || methods.signInMethodCount > 1) {
        Res.string.accounts_sign_in_methods_last_for_admin
    } else {
        onlyMethodText(method)
    }

internal fun onlyMethodText(method: SignInMethod): StringResource =
    when (method) {
        is SignInMethod.Passkey -> Res.string.accounts_sign_in_methods_passkeys_only_method
        is SignInMethod.LinkedAccount -> Res.string.accounts_sign_in_methods_linked_only_method
        SignInMethod.Password, is SignInMethod.AuthenticatorApp -> Res.string.accounts_sign_in_methods_password_only_method
    }

/** The question before a method goes, in the web's words for it. */
@Composable
private fun removeQuestion(
    question: SignInMethodsOverlay.Confirm,
    actions: SignInMethodsActions,
): DockPanel {
    val method = question.method
    val (title, text) =
        when (method) {
            is SignInMethod.Passkey -> {
                stringResource(Res.string.accounts_sign_in_methods_passkeys_remove_dialog_title, method.passkey.name) to
                    stringResource(Res.string.accounts_sign_in_methods_passkeys_remove_dialog_body)
            }

            is SignInMethod.AuthenticatorApp -> {
                stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_title, method.app.name) to
                    stringResource(
                        if (question.turnsSecondStepOff) {
                            Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_last_body
                        } else {
                            Res.string.accounts_sign_in_methods_authenticator_apps_remove_dialog_body
                        },
                    )
            }

            SignInMethod.Password -> {
                stringResource(Res.string.accounts_sign_in_methods_password_remove_dialog_title) to
                    stringResource(Res.string.accounts_sign_in_methods_password_remove_dialog_body)
            }

            is SignInMethod.LinkedAccount -> {
                stringResource(Res.string.accounts_sign_in_methods_linked_unlink_dialog_title, method.link.providerName) to
                    stringResource(Res.string.accounts_sign_in_methods_linked_unlink_dialog_body)
            }
        }
    return questionPanel(
        key = "remove-method",
        title = title,
        text = text,
        act = stringResource(removeText(method)),
        onAct = actions.onConfirmed,
        onClose = actions.onDismiss,
        busy = question.working,
    )
}

/** The new passkey's name; the wide button opens the phone's passkey prompt, and waits while it is open. */
@Composable
private fun addPasskeyPanel(
    passkey: SignInMethodsOverlay.AddPasskey,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_mobile_name_passkey)
    val name = rememberHeldTextFieldState(passkey.name, actions.onAddPasskeyNameChanged)
    val offered = remember { passkey.name }
    val button =
        when {
            passkey.adding -> Res.string.accounts_sign_in_methods_passkeys_waiting
            else -> Res.string.accounts_sign_in_methods_mobile_make_passkey
        }
    return DockPanel(
        key = "add-passkey",
        title = title,
        onClose = actions.onDismiss,
        hasUnsavedChanges = passkey.name != offered && !passkey.adding,
        row = {
            DockButtonRow(
                text = stringResource(button),
                onClick = actions.onCreatePasskey,
                icon = Res.drawable.ic_fingerprint_pattern,
                enabled = passkey.canAdd,
                busy = passkey.adding,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_name_passkey_about))
        PasskeyNameField(name, passkey.name, enabled = !passkey.adding, onDone = { if (passkey.canAdd) actions.onCreatePasskey() })
        PanelHint(stringResource(Res.string.accounts_sign_in_methods_passkeys_add_description))
    }
}

@Composable
private fun renamePasskeyPanel(
    rename: SignInMethodsOverlay.RenamePasskey,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_passkeys_rename_dialog_title)
    val name = rememberHeldTextFieldState(rename.name, actions.onPasskeyNameChanged)
    val save = { if (rename.canSave) actions.onSavePasskeyName() }
    return DockPanel(
        key = "rename-passkey",
        title = title,
        onClose = actions.onDismiss,
        hasUnsavedChanges = rename.name != rename.passkey.name && !rename.saving,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_profile_mobile_name_save),
                onClick = save,
                enabled = rename.canSave,
                busy = rename.saving,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_name_passkey_about))
        PasskeyNameField(name, rename.name, enabled = !rename.saving, onDone = save)
    }
}

@Composable
private fun PasskeyNameField(
    state: TextFieldState,
    name: String,
    enabled: Boolean,
    onDone: () -> Unit,
) = LineField(
    state = state,
    label = stringResource(Res.string.accounts_sign_in_methods_passkeys_name_label),
    error =
        if (isValidSecondFactorName(name)) {
            null
        } else {
            stringResource(Res.string.accounts_sign_in_methods_passkeys_name_invalid, SECOND_FACTOR_NAME_MAX_LENGTH)
        },
    maxLength = SECOND_FACTOR_NAME_MAX_LENGTH,
    enabled = enabled,
    focusOnOpen = true,
    onDone = onDone,
)

/** A new password, that password managers offer to keep, and why the last one was refused. It is never kept with the app's state. */
@Composable
private fun passwordPanel(
    open: SignInMethodsOverlay.Password,
    actions: SignInMethodsActions,
): DockPanel {
    val title =
        stringResource(
            if (open.setting) {
                Res.string.accounts_sign_in_methods_password_set_title
            } else {
                Res.string.accounts_sign_in_methods_mobile_change_password
            },
        )
    val password = remember { TextFieldState() }
    val onEdited by rememberUpdatedState(actions.onPasswordEdited)
    LaunchedEffect(password) {
        snapshotFlow { password.text.toString() }.drop(1).collect { onEdited() }
    }
    val save = { actions.onSavePassword(password.text.toString()) }
    val refused = open.rejections.sortedBy { it.ordinal }.map { stringResource(it.message) }
    return DockPanel(
        key = "password",
        title = title,
        onClose = actions.onDismiss,
        hasUnsavedChanges = password.text.isNotEmpty() && !open.saving,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_save_password),
                onClick = save,
                busy = open.saving,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_others_signed_out))
        LineField(
            state = password,
            label = stringResource(Res.string.accounts_sign_in_methods_password_new_label),
            kind = LineFieldKind.NewPassword,
            error = refused.takeIf { it.isNotEmpty() }?.joinToString(" "),
            enabled = !open.saving,
            focusOnOpen = true,
            onDone = save,
        )
        PanelHint(stringResource(Res.string.accounts_password_hint))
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
