package com.nothomealone.chat.ui.sendtochat

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import com.nothomealone.chat.ui.chatFailureText
import com.nothomealone.chat.ui.share.ChatPickRow
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.modules.ActionItem
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_screens_card_hint
import com.nothomealone.resources.chat_screens_send_to
import com.nothomealone.resources.chat_send_to_chat_cant_post
import com.nothomealone.resources.chat_send_to_chat_closed
import com.nothomealone.resources.chat_send_to_chat_link_not_available
import com.nothomealone.resources.chat_send_to_chat_load_failed
import com.nothomealone.resources.chat_send_to_chat_needs_connection
import com.nothomealone.resources.chat_send_to_chat_no_conversations
import com.nothomealone.resources.chat_send_to_chat_send
import com.nothomealone.resources.chat_send_to_chat_switched_off
import com.nothomealone.resources.chat_send_to_chat_title
import com.nothomealone.resources.chat_share_add_message
import com.nothomealone.resources.common_links_untitled
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_send
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.theme.NhaSpacing
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** How many grey rows stand for the conversations while they load. */
private const val LOADING_CHATS = 3

/**
 * Send to chat (docs/chat/spec.md › Send to chat): the item as it will show, a message to go with it, and the
 * conversations the member may post in, one of them picked. Why it can't be sent shows over the wide button. With a
 * message typed ([changed]) it asks before it closes.
 */
@Composable
internal fun sendToChatPanel(
    item: ActionItem,
    uiState: SendToChatUiState,
    message: TextFieldState,
    changed: Boolean,
    onPick: (conversationId: String) -> Unit,
    onRetry: suspend () -> Unit,
    onSend: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.chat_send_to_chat_title)
    return DockPanel(
        key = "send-to-chat",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = changed && !uiState.sending,
        row = { SendRow(uiState, onRetry, onSend) },
    ) {
        PanelTitle(title)
        ItemRow(item)
        if (uiState.blocked != null) return@DockPanel
        val addMessage = stringResource(Res.string.chat_share_add_message)
        PanelTextField(state = message, label = addMessage, placeholder = addMessage, maxLength = MESSAGE_TEXT_MAX_LENGTH)
        PanelLabel(stringResource(Res.string.chat_screens_send_to))
        Conversations(uiState, onPick)
    }
}

/** What is sent: the item as its card in the chat names it. */
@Composable
private fun ItemRow(item: ActionItem) {
    val module = LocalLinkedModules.current[item.link.module]
    ScreenRow(
        title = item.title.ifBlank { stringResource(Res.string.common_links_untitled) },
        supporting = stringResource(Res.string.chat_screens_card_hint),
        lead = { LeadTile(module?.icon ?: Res.drawable.ic_link) },
    )
}

@Composable
private fun Conversations(
    uiState: SendToChatUiState,
    onPick: (conversationId: String) -> Unit,
) {
    when (val conversations = uiState.chats.conversations) {
        LoadState.Loading -> {
            LoadingRows(rows = LOADING_CHATS)
        }

        is LoadState.Error -> {
            PanelText(stringResource(Res.string.chat_send_to_chat_load_failed))
        }

        is LoadState.Content -> {
            if (conversations.data.isEmpty()) PanelText(stringResource(Res.string.chat_send_to_chat_no_conversations))
            conversations.data.forEach { conversation ->
                key(conversation.id) {
                    ChatPickRow(
                        conversation = conversation,
                        chats = uiState.chats,
                        picked = conversation.id == uiState.chosen?.id,
                        onPick = { onPick(conversation.id) },
                    )
                }
            }
        }
    }
}

@Composable
private fun SendRow(
    uiState: SendToChatUiState,
    onRetry: suspend () -> Unit,
    onSend: () -> Unit,
) {
    val problem = uiState.blocked?.let(::blockText) ?: uiState.refusal?.let(::refusalText)
    Column {
        if (problem != null) {
            Alert(
                text = stringResource(problem),
                variant = AlertVariant.Danger,
                modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space3, end = NhaSpacing.space3, top = NhaSpacing.space2),
            )
        }
        if (uiState.blocked == null && uiState.chats.conversations is LoadState.Error) {
            TryAgainRow(onRefresh = onRetry)
        } else {
            DockButtonRow(
                text =
                    stringResource(
                        if (uiState.online) Res.string.chat_send_to_chat_send else Res.string.chat_send_to_chat_needs_connection,
                    ),
                icon = Res.drawable.ic_send,
                onClick = onSend,
                enabled = uiState.canSend,
                busy = uiState.sending,
            )
        }
    }
}

private fun blockText(blocked: SendToChatBlock): StringResource =
    when (blocked) {
        SendToChatBlock.SwitchedOff -> Res.string.chat_send_to_chat_switched_off
        SendToChatBlock.CantPost -> Res.string.chat_send_to_chat_cant_post
    }

private fun refusalText(refusal: SendToChatRefusal): StringResource =
    when (refusal) {
        SendToChatRefusal.LinkNotAvailable -> Res.string.chat_send_to_chat_link_not_available
        SendToChatRefusal.Closed -> Res.string.chat_send_to_chat_closed
        SendToChatRefusal.SwitchedOff -> Res.string.chat_send_to_chat_switched_off
        SendToChatRefusal.CantPost -> Res.string.chat_send_to_chat_cant_post
        is SendToChatRefusal.Failed -> chatFailureText(refusal.cause)
    }
