package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import com.composeunstyled.Text
import com.nothomealone.platform.SecureWindow
import com.nothomealone.platform.TextSharer
import com.nothomealone.platform.sensitivePlainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_recovery_codes_copy_failed
import com.nothomealone.resources.accounts_recovery_codes_intro
import com.nothomealone.resources.accounts_recovery_codes_list_label
import com.nothomealone.resources.accounts_recovery_codes_saved
import com.nothomealone.resources.accounts_second_factor_copied
import com.nothomealone.resources.accounts_sign_in_methods_done
import com.nothomealone.resources.accounts_sign_in_methods_mobile_copy_all
import com.nothomealone.resources.accounts_sign_in_methods_mobile_share
import com.nothomealone.resources.accounts_sign_in_methods_recovery_codes_save_title
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_share_2
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Save your recovery codes (design 13.3), shown once: the codes, "Copy all" and "Share", one per line, and
 * "I saved my recovery codes". Until that is ticked nothing closes it, not Back nor a swipe, and Done stays
 * off; it has no close button. While it shows, the window keeps out of screenshots and Recents.
 */
@Composable
internal fun RecoveryCodesSheet(
    state: BottomSheetState,
    sheet: SignInMethodsOverlay.RecoveryCodes,
    actions: SignInMethodsOverlayActions,
    textSharer: TextSharer,
    onDismissed: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    // Read outside the sheet, which is a window of its own, so the copy goes where the screen's would.
    val clipboard = LocalClipboard.current
    BottomSheet(
        state = state,
        onDismiss = onDismissed,
        title = stringResource(Res.string.accounts_sign_in_methods_recovery_codes_save_title),
        dismissable = sheet.canDismiss,
        closeButton = false,
        modifier = Modifier.testTag("recovery-codes"),
        footer = {
            Button(
                text = stringResource(Res.string.accounts_sign_in_methods_done),
                onClick = { scope.launch { state.hide() } },
                enabled = sheet.canDismiss,
                modifier = Modifier.fillMaxWidth(),
            )
        },
    ) {
        SecureWindow()
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text = stringResource(Res.string.accounts_recovery_codes_intro),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.mutedForeground,
            )
            CodesGrid(sheet.codes)
            CodesActions(sheet.codes, clipboard, textSharer)
            Checkbox(
                checked = sheet.saved,
                onCheckedChange = actions.onRecoveryCodesSavedChanged,
                label = stringResource(Res.string.accounts_recovery_codes_saved),
            )
        }
    }
}

/** The design's `.sec-codes`: two columns of codes in the mono face, on the sunken surface. */
@Composable
private fun CodesGrid(codes: List<String>) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    val label = stringResource(Res.string.accounts_recovery_codes_list_label)
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .background(colors.muted, shape)
                .border(NhaBorderWidth.borderWidth, colors.border, shape)
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3Point5)
                .semantics { contentDescription = label },
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
    ) {
        codes.chunked(COLUMNS).forEach { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4)) {
                row.forEach { code ->
                    Text(
                        text = code,
                        style = NhaTheme.typography.mono.copy(fontSize = 16.sp, fontWeight = FontWeight.W500),
                        color = colors.foreground,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.weight(1f),
                    )
                }
                // A last code alone keeps its column.
                repeat(COLUMNS - row.size) { Text(text = "", modifier = Modifier.weight(1f)) }
            }
        }
    }
}

/** "Copy all" puts the codes on the clipboard marked sensitive; "Share" hands the same text to the share sheet. */
@Composable
private fun CodesActions(
    codes: List<String>,
    clipboard: Clipboard,
    textSharer: TextSharer,
) {
    val scope = rememberCoroutineScope()
    var copied by remember { mutableStateOf(false) }
    var copyFailed by remember { mutableStateOf(false) }
    val text = codes.joinToString("\n")
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Button(
            text =
                stringResource(
                    if (copied) Res.string.accounts_second_factor_copied else Res.string.accounts_sign_in_methods_mobile_copy_all,
                ),
            onClick = {
                scope.launch {
                    try {
                        clipboard.setClipEntry(sensitivePlainTextClipEntry(text))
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
            variant = ButtonVariant.Secondary,
            leadingIcon = if (copied) Res.drawable.ic_check else Res.drawable.ic_copy,
            modifier = Modifier.weight(1f).testTag("recovery-codes-copy"),
        )
        Button(
            text = stringResource(Res.string.accounts_sign_in_methods_mobile_share),
            onClick = { textSharer.share(text) },
            variant = ButtonVariant.Secondary,
            leadingIcon = Res.drawable.ic_share_2,
            modifier = Modifier.weight(1f).testTag("recovery-codes-share"),
        )
    }
    if (copyFailed) {
        Alert(text = stringResource(Res.string.accounts_recovery_codes_copy_failed), variant = AlertVariant.Danger)
    }
}

private const val COLUMNS = 2
