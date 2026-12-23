package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_recovery_codes_title
import com.nothomealone.resources.accounts_settings_mobile_recovery_codes_text
import com.nothomealone.resources.accounts_settings_mobile_second_step_text
import com.nothomealone.resources.accounts_sign_in_methods_linked_provider_disabled
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_passkey_about
import com.nothomealone.resources.accounts_sign_in_methods_mobile_few_codes
import com.nothomealone.resources.accounts_sign_in_methods_mobile_few_codes_text
import com.nothomealone.resources.accounts_sign_in_methods_mobile_linked_accounts
import com.nothomealone.resources.accounts_sign_in_methods_mobile_never_used
import com.nothomealone.resources.accounts_sign_in_methods_mobile_second_step
import com.nothomealone.resources.accounts_sign_in_methods_mobile_used
import com.nothomealone.resources.accounts_sign_in_methods_mobile_with_username
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_add_title
import com.nothomealone.resources.accounts_sign_in_methods_passkeys_title
import com.nothomealone.resources.accounts_sign_in_methods_password_title
import com.nothomealone.resources.common_recovery_codes_prompt_banner_title
import com.nothomealone.resources.common_second_factor_prompt_banner_title
import com.nothomealone.resources.ic_fingerprint_pattern
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_rectangle_ellipsis
import com.nothomealone.resources.ic_shield_alert
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.isLow
import com.nothomealone.settings.usedDayText
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.WarningRow
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** A password and nothing else: neither another way to sign in nor a second step. */
internal val SignInMethods.onlyPassword: Boolean
    get() = hasPassword && signInMethodCount == 1 && authenticatorApps.isEmpty() && recoveryCodes == RecoveryCodesState.NotNeeded

/** What needs doing first, then the ways to sign in and the second step under their titles, those the member has. */
@Composable
internal fun SignInMethodsList(
    uiState: SignInMethodsUiState,
    methods: SignInMethods,
    actions: SignInMethodsActions,
    clock: PhoneClock,
) {
    FirstToDo(uiState, methods.recoveryCodes, actions)
    if (methods.passkeys.isNotEmpty()) {
        SectionTitle(stringResource(Res.string.accounts_sign_in_methods_passkeys_title))
        methods.passkeys.forEach { passkey ->
            SettingRow(
                text = passkey.name,
                icon = Res.drawable.ic_fingerprint_pattern,
                supporting = usedText(passkey.lastUsedAt, clock),
                onClick = { actions.onOpen(SignInMethod.Passkey(passkey)) },
            )
        }
    }
    if (methods.hasPassword) {
        val password = stringResource(Res.string.accounts_sign_in_methods_password_title)
        SectionTitle(password)
        SettingRow(
            text = password,
            icon = Res.drawable.ic_rectangle_ellipsis,
            supporting = stringResource(Res.string.accounts_sign_in_methods_mobile_with_username),
            onClick = { actions.onOpen(SignInMethod.Password) },
        )
    }
    if (methods.linkedSignIns.isNotEmpty()) {
        SectionTitle(stringResource(Res.string.accounts_sign_in_methods_mobile_linked_accounts))
        methods.linkedSignIns.forEach { link ->
            SettingRow(
                text = link.providerName,
                icon = Res.drawable.ic_link,
                supporting =
                    if (link.providerEnabled) {
                        link.email ?: usedText(link.lastUsedAt, clock)
                    } else {
                        stringResource(Res.string.accounts_sign_in_methods_linked_provider_disabled)
                    },
                onClick = { actions.onOpen(SignInMethod.LinkedAccount(link)) },
            )
        }
    }
    SecondStep(methods, actions, clock)
    if (methods.onlyPassword) {
        EmptyMessage(
            icon = Res.drawable.ic_fingerprint_pattern,
            title = stringResource(Res.string.accounts_sign_in_methods_passkeys_add_title),
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_add_passkey_about),
            roomAbove = NhaSpacing.space14,
        )
    }
}

@Composable
private fun SecondStep(
    methods: SignInMethods,
    actions: SignInMethodsActions,
    clock: PhoneClock,
) {
    val codes = methods.recoveryCodes as? RecoveryCodesState.Available
    if (methods.authenticatorApps.isEmpty() && codes == null) return
    SectionTitle(stringResource(Res.string.accounts_sign_in_methods_mobile_second_step))
    methods.authenticatorApps.forEach { app ->
        SettingRow(
            text = app.name,
            icon = Res.drawable.ic_smartphone,
            supporting = usedText(app.lastUsedAt, clock),
            onClick = { actions.onOpen(SignInMethod.AuthenticatorApp(app)) },
        )
    }
    if (codes != null) {
        SettingRow(
            text = stringResource(Res.string.accounts_recovery_codes_title),
            icon = Res.drawable.ic_list_ordered,
            supporting = codesLeftText(codes),
            onClick = actions.onOpenRecoveryCodes,
        )
    }
}

/** An admin's missing second step or unsaved codes, else that the codes run out: a tap goes straight to the fix. */
@Composable
private fun FirstToDo(
    uiState: SignInMethodsUiState,
    codes: RecoveryCodesState,
    actions: SignInMethodsActions,
) {
    when {
        uiState.banner == SecondStepBanner.AddSecondStep -> {
            WarningRow(
                title = stringResource(Res.string.common_second_factor_prompt_banner_title),
                text = stringResource(Res.string.accounts_settings_mobile_second_step_text),
                icon = Res.drawable.ic_shield_alert,
                onClick = actions.onAddMethod,
            )
        }

        uiState.banner == SecondStepBanner.SaveRecoveryCodes -> {
            WarningRow(
                title = stringResource(Res.string.common_recovery_codes_prompt_banner_title),
                text = stringResource(Res.string.accounts_settings_mobile_recovery_codes_text),
                icon = Res.drawable.ic_shield_alert,
                onClick = actions.onSaveRecoveryCodes,
            )
        }

        codes.isLow() -> {
            WarningRow(
                title = stringResource(Res.string.accounts_sign_in_methods_mobile_few_codes),
                text = stringResource(Res.string.accounts_sign_in_methods_mobile_few_codes_text),
                icon = Res.drawable.ic_shield_alert,
                onClick = actions.onOpenRecoveryCodes,
            )
        }
    }
}

/** "Used today", "Used 14 December", or that it wasn't yet. */
@Composable
internal fun usedText(
    lastUsedAt: Instant?,
    clock: PhoneClock,
): String =
    if (lastUsedAt == null) {
        stringResource(Res.string.accounts_sign_in_methods_mobile_never_used)
    } else {
        stringResource(Res.string.accounts_sign_in_methods_mobile_used, usedDayText(lastUsedAt, clock))
    }
