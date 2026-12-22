package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.chat.data.mentionCandidates
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.rememberFilePicker
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_attach_camera
import com.nothomealone.resources.chat_attach_files
import com.nothomealone.resources.chat_attach_media
import com.nothomealone.resources.chat_composer_attach
import com.nothomealone.resources.chat_composer_cancel_edit
import com.nothomealone.resources.chat_composer_closed
import com.nothomealone.resources.chat_composer_label
import com.nothomealone.resources.chat_composer_placeholder
import com.nothomealone.resources.chat_composer_send
import com.nothomealone.resources.chat_conversation_read_only
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_reply_cancel
import com.nothomealone.resources.chat_reply_replying_to
import com.nothomealone.resources.chat_screens_editing_message
import com.nothomealone.resources.chat_screens_save_message
import com.nothomealone.resources.chat_screens_stop_writing
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_paperclip
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_components_dock_clear
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockWritingRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.mentions.MentionInput
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.plainMessageText
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * A chat's dock row: the message field, or in its place why the member can't write here. While the [conversation]
 * loads it is null: typing already works, and sending waits until it is known whether they may.
 */
@Composable
internal fun ConversationDockRow(
    conversation: Conversation?,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    people: MessagePeople,
    actions: ConversationScreenActions,
    onAttach: () -> Unit,
    onOptions: () -> Unit,
) {
    val readOnly =
        when {
            conversation == null -> {
                null
            }

            conversation.closed -> {
                val partner = directMessagePartner(conversation, people.viewerId)
                stringResource(Res.string.chat_composer_closed, people.nameOf(partner.orEmpty()))
            }

            !conversation.can.post -> {
                stringResource(Res.string.chat_conversation_read_only)
            }

            else -> {
                null
            }
        }
    if (readOnly != null) {
        DockButtonRow(text = readOnly, onClick = {}, onOptions = onOptions, enabled = false)
        return
    }
    val candidates =
        remember(conversation, uiState.members, uiState.viewerId) {
            conversation?.let { mentionCandidates(it, uiState.members, uiState.viewerId) }.orEmpty()
        }
    var focused by remember { mutableStateOf(false) }
    val focus = remember { FocusRequester() }
    FocusOnReplyOrEdit(draft, focus)
    DockWritingRow(
        main = mainAction(draft, onAttach = onAttach, onSend = actions.onSend),
        // An edit can't be saved empty, and carries no files.
        mainEnabled = conversation != null && (draft.editing == null || !draft.value.isBlank),
        onStop = stopAction(draft, focused, actions),
        onOptions = onOptions.takeIf { conversation != null },
        note = writingNote(draft, people.nameOf),
    ) { modifier ->
        val label = stringResource(Res.string.chat_composer_label)
        MentionInput(
            value = draft.value,
            onValueChange = actions.onValueChange,
            candidates = candidates,
            placeholder =
                conversation?.let {
                    stringResource(Res.string.chat_composer_placeholder, conversationName(it, uiState.members, uiState.viewerId))
                } ?: label,
            contentDescription = label,
            modifier = modifier.focusRequester(focus).onFocusChanged { focused = it.hasFocus },
        )
    }
}

/** A reply or an edit just started from a message's options goes straight on to typing; a draft kept from before waits. */
@Composable
private fun FocusOnReplyOrEdit(
    draft: ComposerDraft,
    focus: FocusRequester,
) {
    val about = draft.editing?.id ?: draft.replyTo?.id
    var previous by remember { mutableStateOf(about) }
    LaunchedEffect(about) {
        if (about != null && about != previous) focus.requestFocus()
        previous = about
    }
}

/** The right place: files to attach, then Send in the same spot once there is text, or the check that saves an edit. */
@Composable
private fun mainAction(
    draft: ComposerDraft,
    onAttach: () -> Unit,
    onSend: () -> Unit,
): DockAction =
    when {
        draft.editing != null -> DockAction(stringResource(Res.string.chat_screens_save_message), Res.drawable.ic_check, onClick = onSend)
        draft.value.isBlank -> DockAction(stringResource(Res.string.chat_composer_attach), Res.drawable.ic_plus, onClick = onAttach)
        else -> DockAction(stringResource(Res.string.chat_composer_send), Res.drawable.ic_arrow_up, onClick = onSend)
    }

/**
 * The left place's cross while the member writes: it ends the edit or the reply first, then clears the text
 * and closes the keyboard. A draft left unsent keeps the options there, so opening them never costs the text.
 */
@Composable
private fun stopAction(
    draft: ComposerDraft,
    focused: Boolean,
    actions: ConversationScreenActions,
): DockAction? {
    val focusManager = LocalFocusManager.current
    return when {
        draft.editing != null -> {
            DockAction(stringResource(Res.string.chat_composer_cancel_edit), Res.drawable.ic_x, onClick = actions.onCancelEdit)
        }

        draft.replyTo != null -> {
            DockAction(stringResource(Res.string.chat_reply_cancel), Res.drawable.ic_x, onClick = actions.onCancelReply)
        }

        focused -> {
            val empty = draft.value.text.isEmpty()
            DockAction(
                stringResource(if (empty) Res.string.chat_screens_stop_writing else Res.string.mobile_components_dock_clear),
                Res.drawable.ic_x,
            ) {
                if (!empty) actions.onValueChange(MentionValue())
                focusManager.clearFocus()
            }
        }

        else -> {
            null
        }
    }
}

/** Over the row, the message being answered or changed. */
@Composable
private fun writingNote(
    draft: ComposerDraft,
    nameOf: (memberId: String) -> String,
): (@Composable () -> Unit)? {
    val editing = draft.editing
    val replyTo = draft.replyTo
    return when {
        editing != null -> ({ WritingNote(stringResource(Res.string.chat_screens_editing_message), quotedText(editing, nameOf)) })

        replyTo != null -> (
            {
                WritingNote(stringResource(Res.string.chat_reply_replying_to, nameOf(replyTo.authorId)), quotedText(replyTo, nameOf))
            }
        )

        else -> null
    }
}

@Composable
private fun WritingNote(
    title: String,
    quoted: String,
) {
    val colors = NhaTheme.colors
    val bar = colors.borderStrong
    Column(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space5, end = NhaSpacing.space5, top = NhaSpacing.space3)
                .semantics(mergeDescendants = true) {}
                .drawBehind { drawRect(bar, size = size.copy(width = NhaSpacing.space0Point5.toPx() + NhaBorderWidth.borderWidth.toPx())) }
                .padding(start = NhaSpacing.space3),
    ) {
        Text(
            text = title,
            style = NhaTheme.typography.bodySm,
            fontWeight = NhaFontWeight.weightSemibold,
            color = colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            text = quoted,
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** A message on one line: its text with mentions by name, otherwise its link's label, otherwise its files. */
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

/** What the attach panel's tiles open; the files picked send themselves. */
internal class AttachActions(
    val onCamera: () -> Unit = {},
    val onPhotos: () -> Unit = {},
    val onFiles: () -> Unit = {},
)

@Composable
internal fun rememberAttachActions(
    actions: ConversationScreenActions,
    filesLeft: Int,
): AttachActions {
    val picker = rememberFilePicker(onPicked = actions.onPicked)
    return AttachActions(
        onCamera = { if (!picker.camera()) actions.onNoCameraApp() },
        // Past the limit the picker still opens, and the screen says the files are too many.
        onPhotos = { picker.photosAndVideos(filesLeft.coerceIn(1, MAX_FILES_PER_MESSAGE)) },
        onFiles = picker::files,
    )
}

/** Where to take files from: the camera, the photos or the phone's files. */
@Composable
internal fun attachPanel(
    actions: AttachActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_composer_attach)

    fun closeThen(open: () -> Unit): () -> Unit =
        {
            onClose()
            open()
        }
    val tiles =
        listOf(
            OptionTile(stringResource(Res.string.chat_attach_camera), Res.drawable.ic_camera, onClick = closeThen(actions.onCamera)),
            OptionTile(stringResource(Res.string.chat_attach_media), Res.drawable.ic_image, onClick = closeThen(actions.onPhotos)),
            OptionTile(stringResource(Res.string.chat_attach_files), Res.drawable.ic_paperclip, onClick = closeThen(actions.onFiles)),
        )
    return DockPanel(key = "attach", title = title, onClose = onClose) {
        PanelTitle(title)
        OptionTiles(tiles)
    }
}
