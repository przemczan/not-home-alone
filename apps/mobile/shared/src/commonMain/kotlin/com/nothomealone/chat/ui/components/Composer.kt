package com.nothomealone.chat.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.upload.Upload
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_composer_attach
import com.nothomealone.resources.chat_composer_cancel_edit
import com.nothomealone.resources.chat_composer_label
import com.nothomealone.resources.chat_composer_placeholder
import com.nothomealone.resources.chat_composer_send
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_messages_edit_label
import com.nothomealone.resources.chat_reply_cancel
import com.nothomealone.resources.chat_reply_replying_to
import com.nothomealone.resources.ic_paperclip
import com.nothomealone.resources.ic_send
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.mentions.MentionInput
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The composer under a conversation (design 7.2, 7.4): the paperclip, the [MentionInput] ("Message
 * {name}") and Send, filled, off while there is nothing to send. Above them, the draft's reply strip, "Replying
 * to {name}" over the start of their message, or its edit strip, "Edit the message" over the text as it
 * was; the strip's X calls [onCancelReply] or [onCancelEdit], and the text typed stays.
 *
 * Files picked for the message show in the [UploadTray] above it all ([uploads], design 7.5): Send stays
 * off until every one is uploaded, and while [filesComing] are still copied in, and is on with files and
 * no text. While editing there is no tray, as an
 * edit carries no files; the files wait for the next message.
 *
 * The paperclip calls [onAttach]; without it, while editing or with the tray full, it is shown but off.
 * The screen pads the composer for the keyboard and the navigation bar.
 */
@Composable
fun Composer(
    draft: ComposerDraft,
    conversationName: String,
    candidates: List<Member>,
    nameOf: (memberId: String) -> String,
    onValueChange: (MentionValue) -> Unit,
    onSend: () -> Unit,
    onCancelReply: () -> Unit,
    onCancelEdit: () -> Unit,
    modifier: Modifier = Modifier,
    onAttach: (() -> Unit)? = null,
    uploads: List<Upload> = emptyList(),
    filesComing: Boolean = false,
    maxFileSize: Long? = null,
    onRetryUpload: (uploadId: String) -> Unit = {},
    onRemoveUpload: (uploadId: String) -> Unit = {},
) {
    val colors = NhaTheme.colors
    val border = colors.border
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .background(colors.card)
                .drawBehind { drawLine(border, Offset.Zero, Offset(size.width, 0f), NhaBorderWidth.borderWidth.toPx()) }
                .padding(horizontal = NhaSpacing.space1, vertical = NhaSpacing.space2),
    ) {
        val editing = draft.editing
        val replyTo = draft.replyTo
        val tray = if (editing != null) emptyList() else uploads
        if (tray.isNotEmpty()) {
            UploadTray(
                uploads = tray,
                maxFileSize = maxFileSize,
                onRetry = onRetryUpload,
                onRemove = onRemoveUpload,
                modifier = Modifier.padding(horizontal = NhaSpacing.space1).padding(bottom = NhaSpacing.space2),
            )
        }
        when {
            editing != null -> {
                ComposerStrip(
                    title = stringResource(Res.string.chat_messages_edit_label),
                    quoted = quotedText(editing, nameOf),
                    closeLabel = stringResource(Res.string.chat_composer_cancel_edit),
                    onClose = onCancelEdit,
                )
            }

            replyTo != null -> {
                ComposerStrip(
                    title = stringResource(Res.string.chat_reply_replying_to, nameOf(replyTo.authorId)),
                    quoted = quotedText(replyTo, nameOf),
                    closeLabel = stringResource(Res.string.chat_reply_cancel),
                    onClose = onCancelReply,
                )
            }
        }
        ComposerRow(
            value = draft.value,
            conversationName = conversationName,
            candidates = candidates,
            onValueChange = onValueChange,
            onSend = onSend,
            sendEnabled = draft.canSendWith(tray, filesComing),
            onAttach = onAttach,
        )
    }
}

@Composable
private fun ComposerRow(
    value: MentionValue,
    conversationName: String,
    candidates: List<Member>,
    onValueChange: (MentionValue) -> Unit,
    onSend: () -> Unit,
    sendEnabled: Boolean,
    onAttach: (() -> Unit)?,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.Bottom,
    ) {
        IconButton(
            icon = Res.drawable.ic_paperclip,
            contentDescription = stringResource(Res.string.chat_composer_attach),
            onClick = { onAttach?.invoke() },
            enabled = onAttach != null,
        )
        MentionInput(
            value = value,
            onValueChange = onValueChange,
            candidates = candidates,
            placeholder = stringResource(Res.string.chat_composer_placeholder, conversationName),
            contentDescription = stringResource(Res.string.chat_composer_label),
            modifier = Modifier.weight(1f),
        )
        IconButton(
            icon = Res.drawable.ic_send,
            contentDescription = stringResource(Res.string.chat_composer_send),
            onClick = onSend,
            enabled = sendEnabled,
            filled = true,
        )
    }
}

/** The reply's or the edit's strip: an accent bar, its [title] over the [quoted] start, and X. */
@Composable
private fun ComposerStrip(
    title: String,
    quoted: String,
    closeLabel: String,
    onClose: () -> Unit,
) {
    val colors = NhaTheme.colors
    val accent = colors.brand
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space3, bottom = NhaSpacing.space2)
                .semantics { isTraversalGroup = true },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier =
                Modifier
                    .weight(1f)
                    .drawBehind {
                        val bar = NhaSpacing.space0Point5.toPx() + NhaBorderWidth.borderWidth.toPx()
                        drawRect(accent, size = size.copy(width = bar))
                    }.padding(start = NhaSpacing.space2Point5 + NhaSpacing.space0Point5),
        ) {
            Text(text = title, style = NhaTheme.typography.label, color = colors.foreground)
            Text(
                text = quoted,
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        IconButton(icon = Res.drawable.ic_x, contentDescription = closeLabel, onClick = onClose)
    }
}

/**
 * A message as one line of a strip: its text with mentions by name, otherwise its link's label, otherwise its
 * files.
 */
@Composable
private fun quotedText(
    message: Message,
    nameOf: (memberId: String) -> String,
): String {
    val link = message.link
    return when {
        message.text.isNotEmpty() || (link == null && message.files.isEmpty()) -> {
            plainMessageText(message.text, nameOf)
        }

        link != null -> {
            moduleLinkLabel(link)
        }

        else -> {
            message.files.singleOrNull()?.name
                ?: pluralStringResource(Res.plurals.chat_files_count, message.files.size, message.files.size)
        }
    }
}
