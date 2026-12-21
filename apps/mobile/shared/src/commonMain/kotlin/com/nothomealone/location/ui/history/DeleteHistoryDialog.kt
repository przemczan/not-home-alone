package com.nothomealone.location.ui.history

import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_sharing_delete_dialog_backups
import com.nothomealone.resources.location_sharing_delete_dialog_body
import com.nothomealone.resources.location_sharing_delete_dialog_cancel
import com.nothomealone.resources.location_sharing_delete_dialog_confirm
import com.nothomealone.resources.location_sharing_delete_dialog_title
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * Design 3.5: "Delete your location history?", saying what backups still hold, over the member's own history. Cancel,
 * Back and the scrim keep it.
 */
@Composable
internal fun DeleteHistoryDialog(
    visible: Boolean,
    busy: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(
        visible = visible,
        title = stringResource(Res.string.location_sharing_delete_dialog_title),
        onDismissRequest = onDismiss,
    ) {
        DialogText(stringResource(Res.string.location_sharing_delete_dialog_body), Modifier.padding(bottom = NhaSpacing.space3))
        DialogText(stringResource(Res.string.location_sharing_delete_dialog_backups), Modifier.padding(bottom = NhaSpacing.space5))
        DialogButtons {
            Button(
                text = stringResource(Res.string.location_sharing_delete_dialog_cancel),
                onClick = onDismiss,
                variant = ButtonVariant.Ghost,
            )
            Button(
                text = stringResource(Res.string.location_sharing_delete_dialog_confirm),
                onClick = onConfirm,
                variant = ButtonVariant.Danger,
                // A delete already on its way finishes first.
                enabled = !busy,
                modifier = Modifier.testTag("location-delete-history-confirm"),
            )
        }
    }
}

@Composable
private fun DialogText(
    text: String,
    modifier: Modifier,
) {
    Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.mutedForeground, modifier = modifier)
}
