package com.nothomealone.chat.ui.pins

import androidx.compose.runtime.Composable
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.components.ChatMessage
import com.nothomealone.chat.ui.components.MessageAttachments
import com.nothomealone.chat.ui.dayAndMonth
import com.nothomealone.chat.ui.picturesOf
import com.nothomealone.chat.ui.pinPreview
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_unpin
import com.nothomealone.resources.chat_screens_copy_text
import com.nothomealone.resources.chat_screens_needs_connection
import com.nothomealone.resources.chat_screens_pinned_on
import com.nothomealone.resources.chat_screens_show_in_chat
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.mentions.plainMessageText
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** A pinned message whole, as the chat shows it; a tap on it, but for its files and links, calls [onOptions]. */
@Composable
internal fun PinnedMessage(
    message: Message,
    chat: ChatAbout,
    nameOf: (memberId: String) -> String,
    time: String,
    saving: Set<String>,
    actions: ConversationPinsActions,
    onOptions: () -> Unit,
    onView: (ConversationFile) -> Unit,
) {
    ChatMessage(
        // Every message here is pinned, so none says it, and its reactions are only shown.
        message = message.copy(pinned = null, can = message.can.copy(react = false)),
        author = chat.members.firstOrNull { it.id == message.authorId },
        viewerId = chat.viewerId,
        position = GroupPosition.Single,
        time = time,
        nameOf = nameOf,
        onOptions = onOptions,
        onToggleReaction = {},
        onOpenQuote = actions.onShowInChat,
        onOpenLink = actions.onOpenLink,
        attachments =
            if (message.files.isEmpty()) {
                null
            } else {
                {
                    MessageAttachments(
                        files = message.files,
                        saving = saving,
                        onOpenImage = { onView(picturesOf(message)[it]) },
                        onDownload = actions.onDownload,
                        onLongPress = onOptions,
                    )
                }
            },
    )
}

/** What can be done with a pinned message: going to it in the chat, copying its text, and unpinning it when the member may. */
@Composable
internal fun pinPanel(
    pin: Pin,
    chat: ChatAbout,
    nameOf: (memberId: String) -> String,
    now: Instant,
    timeZone: TimeZone,
    actions: ConversationPinsActions,
    onClose: () -> Unit,
): DockPanel {
    val message = pin.message
    val text = plainMessageText(message.text, nameOf)
    val author = nameOf(message.authorId).replaceFirstChar { it.titlecase() }
    val pinnedOn = dayAndMonth(pin.pinnedAt.toLocalDateTime(timeZone).date, now.toLocalDateTime(timeZone).date)

    fun closeThen(act: () -> Unit): () -> Unit =
        {
            onClose()
            act()
        }
    return DockPanel(
        key = "pin-options",
        title = author,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.chat_screens_show_in_chat),
                icon = Res.drawable.ic_message_circle,
                onClick = closeThen { actions.onShowInChat(message.id) },
            )
        },
    ) {
        PanelTitle(author, supporting = stringResource(Res.string.chat_screens_pinned_on, pinnedOn))
        PanelText(text.ifBlank { pinPreview(message, nameOf) })
        if (text.isNotBlank()) {
            OptionRow(
                text = stringResource(Res.string.chat_screens_copy_text),
                icon = Res.drawable.ic_copy,
                onClick = closeThen { actions.onCopy(text) },
            )
        }
        if (message.can.pin && !chat.offline) {
            OptionRow(
                text = stringResource(Res.string.chat_messages_unpin),
                icon = Res.drawable.ic_pin_off,
                onClick = closeThen { actions.onUnpin(message) },
            )
        }
        if (message.can.pin && chat.offline) PanelText(stringResource(Res.string.chat_screens_needs_connection))
    }
}
