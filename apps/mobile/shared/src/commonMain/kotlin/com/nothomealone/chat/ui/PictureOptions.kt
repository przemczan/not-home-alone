package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.text.intl.Locale
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.upload.formatBytes
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_save_original
import com.nothomealone.resources.chat_screens_share_outside
import com.nothomealone.resources.chat_screens_show_in_chat
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_share_2
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import org.jetbrains.compose.resources.stringResource

/** The viewer's options for the picture [file]; without [onShowInChat] the dock's wide button already does that. */
@Composable
internal fun pictureOptionsPanel(
    file: MessageFile,
    onShowInChat: (() -> Unit)?,
    onShare: (MessageFile) -> Unit,
    onDownload: (MessageFile) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    fun closeThen(act: (MessageFile) -> Unit): () -> Unit =
        {
            onClose()
            act(file)
        }
    return DockPanel(key = "picture-options", title = file.name, onClose = onClose) {
        PanelTitle(file.name, supporting = pictureDetails(file))
        if (onShowInChat != null) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_show_in_chat),
                icon = Res.drawable.ic_message_circle,
                onClick = onShowInChat,
            )
        }
        OptionRow(
            text = stringResource(Res.string.chat_screens_share_outside),
            icon = Res.drawable.ic_share_2,
            onClick = closeThen(onShare),
        )
        OptionRow(
            text = stringResource(Res.string.chat_screens_save_original),
            icon = Res.drawable.ic_download,
            onClick = closeThen(onDownload),
        )
    }
}

/** "3.1 MB · 4032 × 3024", or its size on the disk alone while the picture's isn't known. */
@Composable
private fun pictureDetails(file: MessageFile): String {
    val bytes = formatBytes(file.size, Locale.current.language)
    return if (file.width != null && file.height != null) "$bytes · ${file.width} × ${file.height}" else bytes
}
