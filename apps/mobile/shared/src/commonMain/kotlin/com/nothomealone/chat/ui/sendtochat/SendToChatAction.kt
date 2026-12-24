package com.nothomealone.chat.ui.sendtochat

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.ui.conversationName
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ItemActionSlot
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_send_to_chat_action
import com.nothomealone.resources.chat_send_to_chat_open_chat
import com.nothomealone.resources.chat_send_to_chat_sent
import com.nothomealone.resources.ic_send
import com.nothomealone.ui.components.PanelOverScreen
import kotlinx.coroutines.flow.Flow
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString

/**
 * Chat's item action (docs/mobile-app/decisions/0025): "Send to chat" on another module's item, which needs edit on
 * chat, opening [sendToChatPanel].
 */
class SendToChatAction(
    private val repository: ChatRepository,
    private val chatAccess: Flow<ModuleAccess?>,
    private val online: Flow<Boolean>,
    private val lastUsedChat: LastUsedChat,
) : ItemActionSlot {
    override val label: StringResource = Res.string.chat_send_to_chat_action

    override val icon = Res.drawable.ic_send

    override val needs: ModulePermission = ModulePermission.Edit

    @Composable
    override fun Sheet(host: ItemActionSheetHost) {
        val scope = rememberCoroutineScope()
        val model =
            remember(host.item.link) { SendToChatModel(repository, host.item.link, chatAccess, online, lastUsedChat, scope) }
        SendToChat(model = model, host = host)
    }
}

/**
 * [sendToChatPanel] wired to [model], over the item's screen whatever its design. Sent, it closes and the item's
 * screen says "Sent to …" with "Open chat", which opens that conversation at the Chat tab; the member stays on the
 * item.
 */
@Composable
private fun SendToChat(
    model: SendToChatModel,
    host: ItemActionSheetHost,
) {
    val uiState by model.uiState.collectAsStateWithLifecycle()
    val suggested = host.item.suggestedText.orEmpty()
    val message = rememberTextFieldState(suggested)
    var open by remember { mutableStateOf(true) }
    val names by rememberUpdatedState(conversationNames(uiState))
    LaunchedEffect(model) {
        model.sent.collect { conversation ->
            // Read before closing, which ends this effect once the panel is gone.
            val sentMessage = getString(Res.string.chat_send_to_chat_sent, names[conversation.id].orEmpty())
            val openChat = getString(Res.string.chat_send_to_chat_open_chat)
            open = false
            host.showSnackbar(sentMessage, openChat) {
                host.navigator.openModule(ModuleKeys.CHAT)
                host.navigator.push(ConversationRoute(conversation.id))
            }
        }
    }
    PanelOverScreen(
        panel =
            sendToChatPanel(
                item = host.item,
                uiState = uiState,
                message = message,
                changed = message.text.toString() != suggested,
                onPick = model::onPick,
                onRetry = model::refresh,
                onSend = { model.onSend(message.text.toString()) },
                onClose = { open = false },
            ),
        open = open,
        onGone = host.onClose,
    )
}

/** Each listed conversation's name by its id, as the snackbar says it: another may be picked while one is being sent. */
@Composable
private fun conversationNames(uiState: SendToChatUiState): Map<String, String> {
    val chats = uiState.chats
    return chats.loaded.orEmpty().associate { it.id to conversationName(it, chats.members, chats.viewerId) }
}
