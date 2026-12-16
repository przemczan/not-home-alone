package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import com.composeunstyled.Text
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.chat.data.mentionCandidates
import com.nothomealone.chat.ui.components.Composer
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.rememberFilePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_composer_closed
import com.nothomealone.resources.chat_conversation_back_to_chat
import com.nothomealone.resources.chat_conversation_gone
import com.nothomealone.resources.chat_conversation_gone_body
import com.nothomealone.resources.chat_conversation_loading
import com.nothomealone.resources.chat_conversation_read_only
import com.nothomealone.resources.chat_direct_say_hi
import com.nothomealone.resources.chat_direct_start
import com.nothomealone.resources.chat_messages_empty
import com.nothomealone.resources.chat_room_empty_family
import com.nothomealone.resources.chat_room_empty_private
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_ban
import com.nothomealone.resources.ic_eye
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * Under the messages: the composer, or why there is none, padded for the keyboard and the navigation bar;
 * under the composer, while open, the attach sheet (design 7.4), which pads the navigation bar itself.
 * Typing in the field again closes the sheet, as does starting an edit, which carries no files.
 */
@Composable
internal fun ComposerArea(
    conversation: Conversation,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    people: MessagePeople,
    actions: ConversationScreenActions,
) {
    val colors = NhaTheme.colors
    val mayWrite = conversation.can.post && !conversation.closed
    val mayAttach = mayWrite && draft.editing == null && uiState.uploads.size < MAX_FILES_PER_MESSAGE
    var attaching by rememberSaveable { mutableStateOf(false) }
    var composerFocused by remember { mutableStateOf(false) }
    LaunchedEffect(mayAttach) { if (!mayAttach) attaching = false }
    val picker = rememberFilePicker(onPicked = actions.onPicked)
    Column(modifier = Modifier.fillMaxWidth().background(colors.card)) {
        ComposerOrNotice(
            conversation = conversation,
            uiState = uiState,
            draft = draft,
            people = people,
            actions = actions,
            onAttach = if (mayAttach) ({ attaching = true }) else null,
            modifier =
                Modifier
                    .onFocusChanged {
                        // Only a field focused anew closes the sheet: one focused as it opens loses its focus.
                        if (it.hasFocus && !composerFocused) attaching = false
                        composerFocused = it.hasFocus
                    }.then(
                        if (attaching) {
                            Modifier
                        } else {
                            Modifier.windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars).only(WindowInsetsSides.Bottom))
                        },
                    ),
        )
        if (attaching) {
            AttachSheet(
                maxFileSize = uiState.maxFileSize,
                actions =
                    AttachActions(
                        onCamera = { if (!picker.camera()) actions.onNoCameraApp() },
                        onPhotosAndVideos = { picker.photosAndVideos(MAX_FILES_PER_MESSAGE - uiState.uploads.size) },
                        onFiles = picker::files,
                    ),
                onClose = { attaching = false },
            )
        }
    }
}

@Composable
private fun ComposerOrNotice(
    conversation: Conversation,
    uiState: ConversationUiState,
    draft: ComposerDraft,
    people: MessagePeople,
    actions: ConversationScreenActions,
    onAttach: (() -> Unit)?,
    modifier: Modifier,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        when {
            conversation.closed -> {
                val partner = directMessagePartner(conversation, people.viewerId)
                Alert(
                    text = stringResource(Res.string.chat_composer_closed, partner?.let(people.nameOf) ?: people.nameOf("")),
                    modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                )
            }

            !conversation.can.post -> {
                ReadOnlyNotice()
            }

            else -> {
                val candidates =
                    remember(
                        conversation,
                        uiState.members,
                        uiState.viewerId,
                    ) { mentionCandidates(conversation, uiState.members, uiState.viewerId) }
                Composer(
                    draft = draft,
                    conversationName = conversationName(conversation, uiState.members, uiState.viewerId),
                    candidates = candidates,
                    nameOf = people.nameOf,
                    onValueChange = actions.onValueChange,
                    onSend = actions.onSend,
                    onCancelReply = actions.onCancelReply,
                    onCancelEdit = actions.onCancelEdit,
                    onAttach = onAttach,
                    uploads = uiState.uploads,
                    filesComing = uiState.filesComing,
                    maxFileSize = uiState.maxFileSize,
                    onRetryUpload = actions.onRetryUpload,
                    onRemoveUpload = actions.onRemoveUpload,
                )
            }
        }
    }
}

/** "You can read this conversation but not write in it.", in the composer's place, as the web's. */
@Composable
private fun ReadOnlyNotice() {
    val colors = NhaTheme.colors
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(NhaSpacing.space4)
                .background(colors.secondary, RoundedCornerShape(NhaRadius.md))
                .heightIn(min = NhaSpacing.space12)
                .semantics(mergeDescendants = true) {}
                .padding(horizontal = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_eye, contentDescription = null, size = NhaSpacing.space4, tint = colors.mutedForeground)
        Text(
            text = stringResource(Res.string.chat_conversation_read_only),
            style = NhaTheme.typography.bodySm,
            color = colors.mutedForeground,
            textAlign = TextAlign.Center,
        )
    }
}

/** The conversation is deleted, or the member is no longer in it: why, and back to the conversations. */
@Composable
internal fun ConversationGone(onBack: () -> Unit) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.Center) {
        EmptyState(
            icon = Res.drawable.ic_ban,
            title = stringResource(Res.string.chat_conversation_gone),
            text = stringResource(Res.string.chat_conversation_gone_body),
            modifier = Modifier.fillMaxWidth(),
            action = {
                Button(
                    text = stringResource(Res.string.chat_conversation_back_to_chat),
                    onClick = onBack,
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_arrow_left,
                )
            },
        )
    }
}

/** While the conversation or its messages first load. */
@Composable
internal fun ConversationLoading() {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Spinner(contentDescription = stringResource(Res.string.chat_conversation_loading))
    }
}

/** No message yet: "Say hi to Tomek" in a direct message, else who sees the room, as the web's. */
@Composable
internal fun NoMessagesYet(
    conversation: Conversation,
    people: MessagePeople,
) {
    val partner = directMessagePartner(conversation, people.viewerId)
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.Bottom) {
        if (conversation.kind == ConversationKind.Direct) {
            val name = people.nameOf(partner.orEmpty())
            EmptyState(
                icon = Res.drawable.ic_message_circle,
                title = stringResource(Res.string.chat_direct_say_hi, name),
                text = stringResource(Res.string.chat_direct_start, name),
                modifier = Modifier.fillMaxWidth(),
            )
        } else {
            EmptyState(
                icon = Res.drawable.ic_message_circle,
                title = stringResource(Res.string.chat_messages_empty),
                text =
                    stringResource(
                        if (conversation.kind ==
                            ConversationKind.PrivateRoom
                        ) {
                            Res.string.chat_room_empty_private
                        } else {
                            Res.string.chat_room_empty_family
                        },
                    ),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
