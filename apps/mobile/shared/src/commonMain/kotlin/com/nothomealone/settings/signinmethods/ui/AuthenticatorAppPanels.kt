package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.Composable
import com.nothomealone.platform.SecureWindow
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_second_factor_code_label
import com.nothomealone.resources.accounts_second_factor_copied
import com.nothomealone.resources.accounts_second_factor_copy_setup_key_failed
import com.nothomealone.resources.accounts_second_factor_qr_code_alt
import com.nothomealone.resources.accounts_second_factor_wrong_code
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_add_title
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_copy_setup_key
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_expired
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_name_invalid
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_name_step
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_restart
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_app
import com.nothomealone.resources.accounts_sign_in_methods_mobile_enter_code
import com.nothomealone.resources.accounts_sign_in_methods_mobile_enter_code_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_open_on_phone
import com.nothomealone.resources.accounts_sign_in_methods_mobile_open_on_phone_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_scan
import com.nothomealone.resources.accounts_sign_in_methods_mobile_type_key
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.settings.signinmethods.data.SECOND_FACTOR_NAME_MAX_LENGTH
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.ui.components.CodeBox
import com.nothomealone.ui.components.CopyRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.QrCode
import com.nothomealone.ui.components.rememberHeldTextFieldState
import org.jetbrains.compose.resources.stringResource

/** Adding an authenticator app, one step at a time: its key, then the code it shows; an expired setup starts again. */
@Composable
internal fun authenticatorAppPanel(
    setup: SignInMethodsOverlay.AddAuthenticatorApp,
    actions: SignInMethodsActions,
): DockPanel =
    when {
        setup.expired -> expiredPanel(setup, actions)
        setup.enteringCode -> codePanel(setup, actions)
        else -> keyPanel(setup, actions)
    }

/**
 * The key on every way to an app: the app on this phone first, the QR code for another phone, and the key to type. It is
 * the app's secret, so it is kept out of screenshots as the recovery codes are.
 */
@Composable
private fun keyPanel(
    setup: SignInMethodsOverlay.AddAuthenticatorApp,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_add_title)
    return DockPanel(
        key = "authenticator-app-key",
        title = title,
        onClose = actions.onDismiss,
        hasUnsavedChanges = setup.changed,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_enter_code),
                onClick = actions.onEnterAuthenticatorAppCode,
            )
        },
    ) {
        SecureWindow()
        PanelTitle(title)
        OptionRow(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_open_on_phone),
            icon = Res.drawable.ic_smartphone,
            supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_open_on_phone_about),
            onClick = actions.onOpenInAuthenticatorApp,
        )
        PanelLabel(stringResource(Res.string.accounts_sign_in_methods_mobile_scan))
        QrCode(
            image = setup.enrolment.qrCode,
            contentDescription = stringResource(Res.string.accounts_second_factor_qr_code_alt),
        )
        PanelLabel(stringResource(Res.string.accounts_sign_in_methods_mobile_type_key))
        CodeBox(
            setup.enrolment.setupKey
                .chunked(KEY_GROUP)
                .joinToString(" "),
        )
        CopyRow(
            text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_copy_setup_key),
            copies = setup.enrolment.setupKey,
            copied = stringResource(Res.string.accounts_second_factor_copied),
            failed = stringResource(Res.string.accounts_second_factor_copy_setup_key_failed),
            secret = true,
        )
    }
}

/** The code the app shows, and the name it gets here. Closing goes back to the key. */
@Composable
private fun codePanel(
    setup: SignInMethodsOverlay.AddAuthenticatorApp,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_mobile_enter_code)
    val nameLabel = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_name_step)
    val code = rememberHeldTextFieldState(setup.code, actions.onAuthenticatorAppCodeChanged)
    val name = rememberHeldTextFieldState(setup.name, actions.onAuthenticatorAppNameChanged)
    val add = { if (setup.canAdd) actions.onAddAuthenticatorAppConfirmed() }
    return DockPanel(
        key = "authenticator-app-code",
        title = title,
        onClose = actions.onDismiss,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_add_app),
                onClick = add,
                enabled = setup.canAdd,
                busy = setup.adding,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_enter_code_about))
        LineField(
            state = code,
            label = stringResource(Res.string.accounts_second_factor_code_label),
            kind = LineFieldKind.OneTimeCode,
            error = if (setup.wrongCode) stringResource(Res.string.accounts_second_factor_wrong_code) else null,
            maxLength = TOTP_CODE_LENGTH,
            focusOnOpen = true,
            onDone = add,
        )
        PanelLabel(nameLabel)
        LineField(
            state = name,
            label = nameLabel,
            error =
                if (setup.nameValid) {
                    null
                } else {
                    stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_name_invalid, SECOND_FACTOR_NAME_MAX_LENGTH)
                },
            maxLength = SECOND_FACTOR_NAME_MAX_LENGTH,
            onDone = add,
        )
    }
}

@Composable
private fun expiredPanel(
    setup: SignInMethodsOverlay.AddAuthenticatorApp,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_add_title)
    return DockPanel(
        key = "authenticator-app-expired",
        title = title,
        onClose = actions.onDismiss,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_restart),
                onClick = actions.onRestartAuthenticatorApp,
                icon = Res.drawable.ic_rotate_cw,
                busy = setup.restarting,
            )
        },
    ) {
        PanelTitle(title)
        PanelText(stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_expired))
    }
}

/** How many of the key's letters stand together, as authenticator apps show it. */
private const val KEY_GROUP = 4
