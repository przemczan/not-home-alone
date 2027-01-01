package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.ui.components.viewerImages
import com.nothomealone.files.ui.ImageViewer
import com.nothomealone.files.ui.Picture
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_messages_reply
import com.nothomealone.resources.chat_screens_save_to_phone
import com.nothomealone.resources.chat_screens_show_in_chat
import com.nothomealone.resources.chat_viewer_position
import com.nothomealone.resources.chat_viewer_sent_at
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_reply
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.closeThen
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** The pictures of [message] the viewer pages through. */
internal fun picturesOf(message: Message): List<ConversationFile> =
    viewerImages(message.files).map { ConversationFile(it, message.id, message.authorId, message.createdAt) }

private fun MessageFile.toPicture() = Picture(id = id, name = name, thumbnailUrl = thumbnailUrl, displayUrl = displayUrl)

/** What can be done with a picture in the viewer. */
internal class ViewedPictureActions(
    /** The wide button in the chat the picture was opened from; null where the member can't reply. */
    val onReply: (() -> Unit)? = null,
    /** Brings the picture's message into view in its chat. It is the wide button where there is no reply. */
    val onShowInChat: (messageId: String) -> Unit = {},
    val onShare: (MessageFile) -> Unit = {},
    val onDownload: (MessageFile) -> Unit = {},
)

/**
 * The image viewer over a screen of chat, on the one of [pictures] whose file is [fileId]. Swiping tells [onView] which
 * one shows, with the message it came in. Replying and going to the message close it, and so does the picture going.
 */
@Composable
internal fun ViewedPicture(
    pictures: List<ConversationFile>,
    fileId: String,
    nameOf: (memberId: String) -> String,
    now: Instant,
    timeZone: TimeZone,
    snackbar: SnackbarHostState,
    actions: ViewedPictureActions,
    onView: (ConversationFile) -> Unit,
    onClose: () -> Unit,
) {
    val index = pictures.indexOfFirst { it.file.id == fileId }
    LaunchedEffect(index < 0) { if (index < 0) onClose() }
    if (index < 0) return
    val viewed = pictures[index]
    var optionsOpen by remember { mutableStateOf(false) }
    val showInChat = {
        onClose()
        actions.onShowInChat(viewed.messageId)
    }
    val reply =
        actions.onReply?.let { onReply ->
            {
                onClose()
                onReply()
            }
        }
    ImageViewer(
        images = remember(pictures) { pictures.map { it.file.toPicture() } },
        initialIndex = index,
        title = nameOf(viewed.authorId).replaceFirstChar { it.titlecase() },
        status = pictureStatus(viewed, index, pictures.size, now, timeZone),
        snackbar = snackbar,
        onPageChange = { onView(pictures[it]) },
        onClose = onClose,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = snackbar,
                panel =
                    if (optionsOpen) {
                        pictureOptionsPanel(
                            file = viewed.file,
                            onShowInChat = showInChat.takeIf { reply != null },
                            onShare = actions.onShare,
                            onDownload = actions.onDownload,
                            onClose = { optionsOpen = false },
                        )
                    } else {
                        null
                    },
            ) {
                DockButtonRow(
                    text = stringResource(if (reply != null) Res.string.chat_messages_reply else Res.string.chat_screens_show_in_chat),
                    icon = if (reply != null) Res.drawable.ic_reply else Res.drawable.ic_message_circle,
                    onClick = closeThen(reply ?: showInChat),
                    onOptions = { optionsOpen = true },
                    secondary =
                        DockAction(
                            label = stringResource(Res.string.chat_screens_save_to_phone),
                            icon = Res.drawable.ic_download,
                            onClick = { actions.onDownload(viewed.file) },
                        ),
                    main = reply != null,
                )
            }
        },
    )
}

/** "Today at 08:30 · 1 of 2": when it was sent, and its place among several. */
@Composable
private fun pictureStatus(
    picture: ConversationFile,
    index: Int,
    count: Int,
    now: Instant,
    timeZone: TimeZone,
): ScreenStatus {
    val day = dayLabel(picture.sentAt.toLocalDateTime(timeZone).date, today = now.toLocalDateTime(timeZone).date)
    val sentAt = stringResource(Res.string.chat_viewer_sent_at, day, clockTime(picture.sentAt, timeZone))
    if (count == 1) return ScreenStatus(sentAt)
    return ScreenStatus("$sentAt · ${stringResource(Res.string.chat_viewer_position, (index + 1).toString(), count.toString())}")
}
