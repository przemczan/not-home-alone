package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.then
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.composeunstyled.Text
import com.nothomealone.platform.SecureWindow
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_second_factor_copied
import com.nothomealone.resources.accounts_second_factor_copy_setup_key_failed
import com.nothomealone.resources.accounts_second_factor_qr_code_alt
import com.nothomealone.resources.accounts_second_factor_wrong_code
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_add
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_add_title
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_code_step
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_copy_setup_key
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_expired
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_name_invalid
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_name_step
import com.nothomealone.resources.accounts_sign_in_methods_authenticator_apps_restart
import com.nothomealone.resources.accounts_sign_in_methods_cancel
import com.nothomealone.resources.accounts_sign_in_methods_mobile_add_to_app
import com.nothomealone.resources.accounts_sign_in_methods_mobile_cant_open
import com.nothomealone.resources.accounts_sign_in_methods_mobile_open_in_app
import com.nothomealone.resources.accounts_sign_in_methods_mobile_scan_on_other_device
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.ic_timer
import com.nothomealone.settings.signinmethods.data.SECOND_FACTOR_NAME_MAX_LENGTH
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.FieldControl
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Add an authenticator app (design 13.2): the app on this phone first, through the `otpauth://` link,
 * the setup key to copy when none opens it, the QR code for another device, then the name and the code
 * it shows. Once the setup expired (13.13) the steps give way to the web's message and "Start again".
 * While the app is being added the sheet stays.
 */
@Composable
internal fun TotpEnrolmentSheet(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.AddAuthenticatorApp,
    actions: SignInMethodsOverlayActions,
    onDismissed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    // Read outside the sheet, which is a window of its own, so the copy goes where the screen's would.
    val clipboard = LocalClipboard.current
    BottomSheet(
        state = state,
        onDismiss = onDismissed,
        title = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_add_title),
        dismissable = !sheet.adding,
        modifier = Modifier.testTag("add-authenticator-app"),
        footer = {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Button(
                    text = stringResource(Res.string.accounts_sign_in_methods_cancel),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Ghost,
                    enabled = !sheet.adding,
                    modifier = Modifier.weight(1f),
                )
                if (sheet.expired) {
                    Button(
                        text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_restart),
                        onClick = actions.onRestartAuthenticatorApp,
                        leadingIcon = Res.drawable.ic_rotate_cw,
                        loading = sheet.restarting,
                        modifier = Modifier.weight(1f),
                    )
                } else {
                    Button(
                        text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_add),
                        onClick = actions.onAddAuthenticatorApp,
                        enabled = sheet.canAdd,
                        loading = sheet.adding,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        },
    ) {
        // The setup key and its QR code are the app's secret, kept out of screenshots as the recovery codes are.
        SecureWindow()
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            if (sheet.expired) {
                Alert(
                    text = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_expired),
                    variant = AlertVariant.Warning,
                    icon = Res.drawable.ic_timer,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                EnrolmentSteps(sheet, clipboard, actions)
            }
        }
    }
}

@Composable
private fun EnrolmentSteps(
    sheet: SignInMethodsOverlay.AddAuthenticatorApp,
    clipboard: Clipboard,
    actions: SignInMethodsOverlayActions,
) {
    val colors = NhaTheme.colors
    Step(number = 1, title = stringResource(Res.string.accounts_sign_in_methods_mobile_add_to_app))
    Button(
        text = stringResource(Res.string.accounts_sign_in_methods_mobile_open_in_app),
        onClick = actions.onOpenInAuthenticatorApp,
        leadingIcon = Res.drawable.ic_smartphone,
        modifier = Modifier.fillMaxWidth(),
    )
    SetupKey(sheet.enrolment.setupKey, clipboard)
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
        QrCode(sheet.enrolment.qrCode)
        Text(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_scan_on_other_device),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
            modifier = Modifier.weight(1f),
        )
    }

    val stepName = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_name_step)
    Step(number = 2, title = stepName)
    val name = rememberHeldTextFieldState(sheet.name, actions.onAuthenticatorAppNameChanged)
    val nameError =
        if (sheet.nameValid) {
            null
        } else {
            stringResource(
                Res.string.accounts_sign_in_methods_authenticator_apps_name_invalid,
                SECOND_FACTOR_NAME_MAX_LENGTH,
            )
        }
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Input(
            state = name,
            field = FieldControl(label = stepName, error = nameError),
            inputTransformation = remember { InputTransformation.maxLength(SECOND_FACTOR_NAME_MAX_LENGTH) },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            modifier = Modifier.testTag("authenticator-app-name"),
        )
        nameError?.let { FieldError(it) }
    }

    val stepCode = stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_code_step)
    Step(number = 3, title = stepCode)
    val code = rememberHeldTextFieldState(sheet.code, actions.onAuthenticatorAppCodeChanged)
    val codeError = if (sheet.wrongCode) stringResource(Res.string.accounts_second_factor_wrong_code) else null
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Input(
            state = code,
            field = FieldControl(label = stepCode, error = codeError),
            inputTransformation = remember { digitsOnly.then(InputTransformation.maxLength(TOTP_CODE_LENGTH)) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
            onKeyboardAction = { if (sheet.canAdd) actions.onAddAuthenticatorApp() },
            modifier = Modifier.testTag("authenticator-app-code"),
        )
        codeError?.let { FieldError(it) }
    }
}

/** The design's `.sec-step`: the step's number in an accent circle, then what to do. */
@Composable
private fun Step(
    number: Int,
    title: String,
) {
    val colors = NhaTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5), verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier.size(NhaSpacing.space6).background(colors.brandSubtle, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = number.toString(),
                style = NhaTheme.typography.bodySm.copy(fontWeight = FontWeight.W600),
                color = colors.brandSubtleForeground,
            )
        }
        Text(
            text = title,
            style = NhaTheme.typography.body.copy(fontWeight = FontWeight.W600),
            color = colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
    }
}

/** The key in groups of four, as authenticator apps show it, with a copy that Android keeps out of its preview. */
@Composable
private fun SetupKey(
    key: String,
    clipboard: Clipboard,
) {
    val colors = NhaTheme.colors
    val scope = rememberCoroutineScope()
    var copied by remember { mutableStateOf(false) }
    var copyFailed by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(NhaRadius.md)
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
        Text(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_cant_open),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
        )
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .heightIn(min = NhaSpacing.controlLg)
                    .background(colors.muted, shape)
                    .border(NhaBorderWidth.borderWidth, colors.border, shape)
                    .padding(start = NhaSpacing.space3Point5, end = NhaSpacing.space1),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = key.chunked(KEY_GROUP).joinToString(" "),
                style = NhaTheme.typography.mono.copy(fontSize = 16.sp, fontWeight = FontWeight.W500, letterSpacing = 0.04.em),
                color = colors.foreground,
                modifier = Modifier.weight(1f).testTag("setup-key"),
            )
            IconButton(
                icon = if (copied) Res.drawable.ic_check else Res.drawable.ic_copy,
                contentDescription =
                    if (copied) {
                        stringResource(Res.string.accounts_second_factor_copied)
                    } else {
                        stringResource(Res.string.accounts_sign_in_methods_authenticator_apps_copy_setup_key)
                    },
                onClick = {
                    scope.launch {
                        try {
                            clipboard.setClipEntry(sensitivePlainTextClipEntry(key))
                            // Android 13 and later confirm a copy themselves.
                            copied = !systemConfirmsCopy
                            copyFailed = false
                        } catch (cancelled: CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            copyFailed = true
                        }
                    }
                },
            )
        }
        if (copyFailed) {
            Alert(text = stringResource(Res.string.accounts_second_factor_copy_setup_key_failed), variant = AlertVariant.Danger)
        }
    }
}

/** The server's QR code, dark on white in either theme so any camera reads it (the design's `.sec-qr`). */
@Composable
private fun QrCode(dataUrl: String) {
    val shape = RoundedCornerShape(NhaRadius.md)
    Box(
        modifier =
            Modifier
                .size(QR_SIZE)
                .background(Color.White, shape)
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, shape)
                .padding(NhaSpacing.space2),
    ) {
        AsyncImage(
            model = dataUrl,
            contentDescription = stringResource(Res.string.accounts_second_factor_qr_code_alt),
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize().testTag("qr-code"),
        )
    }
}

/** An error under a control, as [com.nothomealone.ui.components.Field] draws one. */
@Composable
internal fun FieldError(text: String) {
    val colors = NhaTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5), verticalAlignment = Alignment.Top) {
        Icon(icon = Res.drawable.ic_circle_alert, contentDescription = null, size = NhaSpacing.space4Point5, tint = colors.destructiveText)
        Text(text = text, style = NhaTheme.typography.bodySm, color = colors.destructiveText, textAlign = TextAlign.Start)
    }
}

private val digitsOnly = InputTransformation { if (!asCharSequence().all(Char::isDigit)) revertAllChanges() }

private const val KEY_GROUP = 4

// The design's QR code on 13.2; no spacing token is 96.
private val QR_SIZE = 96.dp
