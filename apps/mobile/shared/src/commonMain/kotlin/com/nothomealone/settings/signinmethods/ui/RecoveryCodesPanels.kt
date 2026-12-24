package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.Composable
import com.nothomealone.platform.SecureWindow
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_recovery_codes_list_label
import com.nothomealone.resources.accounts_recovery_codes_title
import com.nothomealone.resources.accounts_second_factor_copied
import com.nothomealone.resources.accounts_sign_in_methods_mobile_codes_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_codes_once
import com.nothomealone.resources.accounts_sign_in_methods_mobile_codes_saved
import com.nothomealone.resources.accounts_sign_in_methods_mobile_codes_use
import com.nothomealone.resources.accounts_sign_in_methods_mobile_copy_all
import com.nothomealone.resources.accounts_sign_in_methods_mobile_copy_failed
import com.nothomealone.resources.accounts_sign_in_methods_mobile_share
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_left
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_regenerate
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_save_title
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_share_2
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.ui.components.CodeBox
import com.nothomealone.ui.components.CopyRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Meter
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** How many recovery codes the server makes at once. */
private const val RECOVERY_CODE_COUNT = 10

/** "8 of 10 left". */
@Composable
internal fun codesLeftText(codes: RecoveryCodesState.Available): String =
    pluralStringResource(
        Res.plurals.accounts_sign_in_methods_recovery_codes_left,
        codes.left,
        codes.left,
        RECOVERY_CODE_COUNT.toString(),
    )

/** How many [codes] are left and what they are for; the wide button makes new ones, which stops the old ones. */
@Composable
internal fun recoveryCodesLeftPanel(
    codes: RecoveryCodesState.Available,
    making: Boolean,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_recovery_codes_title)
    return DockPanel(
        key = "recovery-codes-left",
        title = title,
        onClose = actions.onDismiss,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_regenerate),
                onClick = actions.onMakeNewRecoveryCodes,
                icon = Res.drawable.ic_refresh_cw,
                busy = making,
            )
        },
    ) {
        PanelTitle(title, supporting = codesLeftText(codes))
        Meter(part = codes.left.coerceAtMost(RECOVERY_CODE_COUNT), all = RECOVERY_CODE_COUNT)
        PanelText(stringResource(Res.string.accounts_sign_in_methods_mobile_codes_about))
    }
}

/**
 * The [codes], shown this once: only the wide button closes the panel. While it shows, the window keeps out of
 * screenshots and Recents.
 */
@Composable
internal fun recoveryCodesPanel(
    codes: List<String>,
    actions: SignInMethodsActions,
): DockPanel {
    val title = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_save_title)
    val text = codes.joinToString("\n")
    return DockPanel(
        key = "recovery-codes",
        title = title,
        onClose = {},
        locked = true,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_codes_saved),
                onClick = actions.onRecoveryCodesSaved,
                icon = Res.drawable.ic_check,
                hasCross = false,
            )
        },
    ) {
        SecureWindow()
        PanelTitle(title, supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_codes_once))
        PanelText(stringResource(Res.string.accounts_sign_in_methods_mobile_codes_use))
        CodeBox(codes = codes, label = stringResource(Res.string.accounts_recovery_codes_list_label))
        CopyRow(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_copy_all),
            copies = text,
            copied = stringResource(Res.string.accounts_second_factor_copied),
            failed = stringResource(Res.string.accounts_sign_in_methods_mobile_copy_failed),
            secret = true,
        )
        OptionRow(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_share),
            icon = Res.drawable.ic_share_2,
            onClick = { actions.onShareCodes(text) },
        )
    }
}
