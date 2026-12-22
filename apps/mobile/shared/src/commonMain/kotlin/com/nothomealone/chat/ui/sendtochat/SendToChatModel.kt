package com.nothomealone.chat.ui.sendtochat

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.ui.share.ChatsToSendTo
import com.nothomealone.chat.ui.share.ChatsToSendToSource
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** The contracts' `MESSAGE_TEXT_MAX_LENGTH`: the most a message's text may hold. */
internal const val MESSAGE_TEXT_MAX_LENGTH = 4000

/** Why the member can't send from chat any more, the panel being open. */
enum class SendToChatBlock {
    /** Chat was switched off. */
    SwitchedOff,

    /** The member's permission on chat dropped below edit, or to none. */
    CantPost,
}

/** Why the server refused a send (docs/chat/spec.md › Send to chat); nothing was posted. */
sealed interface SendToChatRefusal {
    /** `validation-failed` with `link-not-available`: the item is gone, private, or out of the member's reach. */
    data object LinkNotAvailable : SendToChatRefusal

    /** The conversation takes no new messages, as a direct message whose other member was removed. */
    data object Closed : SendToChatRefusal

    data object SwitchedOff : SendToChatRefusal

    data object CantPost : SendToChatRefusal

    /** Any other error, which the common message explains. */
    data class Failed(
        val cause: Exception,
    ) : SendToChatRefusal
}

/**
 * Chat's item action, "Send to chat" (docs/chat/spec.md › Send to chat): the conversations the member may
 * post in, the one used last chosen until they pick another, and Send, which posts the [link] with the text and
 * names the conversation it went to in [sent]. A refusal shows in [SendToChatUiState.refusal] and goes once
 * another conversation is picked; chat switched off, or the member's permission on it lowered, while it is
 * open blocks Send. It lives as long as its panel, in the panel's [scope].
 */
class SendToChatModel(
    private val repository: ChatRepository,
    private val link: StoredLink,
    chatAccess: Flow<ModuleAccess?>,
    online: Flow<Boolean>,
    private val lastUsedChat: LastUsedChat,
    private val scope: CoroutineScope,
) {
    private val sentChannel = Channel<Conversation>(Channel.BUFFERED)
    private val form = MutableStateFlow(Form())

    /** The conversation the item was sent to; the panel then closes and says so. */
    val sent: Flow<Conversation> = sentChannel.receiveAsFlow()

    val uiState: StateFlow<SendToChatUiState> =
        combine(
            ChatsToSendToSource(repository, lastUsedChat).chats,
            chatAccess.map(::blockOf),
            online,
            form,
        ) { chats, blocked, online, form ->
            SendToChatUiState(
                chats = chats,
                picked = form.picked,
                blocked = blocked,
                online = online,
                sending = form.sending,
                refusal = form.refusal,
            )
        }.stateIn(scope, SharingStarted.Eagerly, SendToChatUiState())

    /** "Try again" on the conversations. */
    suspend fun refresh() = repository.refreshConversations()

    /** A conversation's row; another conversation may take what this one refused, so the refusal goes. */
    fun onPick(conversationId: String) {
        form.update { it.copy(picked = conversationId, refusal = null) }
    }

    /** Send, with [message] as the member left it in the field; only while [SendToChatUiState.canSend]. */
    fun onSend(message: String) {
        val state = uiState.value
        val conversation = state.chosen ?: return
        if (!state.canSend) return
        form.update { it.copy(sending = true, refusal = null) }
        scope.launch {
            try {
                repository.postMessage(conversation.id, message.trim(), replyToId = null, link = link)
                lastUsedChat.onUsed(conversation.id)
                sentChannel.send(conversation)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                form.update { it.copy(refusal = refusalOf(exception)) }
            } finally {
                form.update { it.copy(sending = false) }
            }
        }
    }

    private data class Form(
        val picked: String? = null,
        val sending: Boolean = false,
        val refusal: SendToChatRefusal? = null,
    )
}

data class SendToChatUiState(
    val chats: ChatsToSendTo = ChatsToSendTo(),
    /** The conversation the member picked; null until they pick one. */
    val picked: String? = null,
    /** Why Send is off for good while the panel is open; null while the member may post. */
    val blocked: SendToChatBlock? = null,
    val online: Boolean = true,
    val sending: Boolean = false,
    /** Why the last send was refused; null before one, or once another conversation is picked. */
    val refusal: SendToChatRefusal? = null,
) {
    /** Where Send posts; null when no conversation takes it. */
    val chosen: Conversation? = chats.chosen(picked)

    val canSend: Boolean = online && blocked == null && !sending && chosen != null
}

/** Why the member can't post in chat, by chat's [access]; null while they may, or while the modules load. */
internal fun blockOf(access: ModuleAccess?): SendToChatBlock? =
    when (access) {
        null -> null
        ModuleAccess.SwitchedOff -> SendToChatBlock.SwitchedOff
        ModuleAccess.NotAvailable -> SendToChatBlock.CantPost
        is ModuleAccess.Open -> if (access.permission == ModulePermission.Edit) null else SendToChatBlock.CantPost
    }

/** The refusal [exception] stands for, by the server's problem type and reasons. */
internal fun refusalOf(exception: Exception): SendToChatRefusal {
    val problem = (exception as? ApiProblemException)?.problem ?: return SendToChatRefusal.Failed(exception)
    return when {
        problem.type == SendToChatProblems.VALIDATION_FAILED && SendToChatProblems.LINK_NOT_AVAILABLE in problem.reasons -> {
            SendToChatRefusal.LinkNotAvailable
        }

        problem.type == SendToChatProblems.CONVERSATION_CLOSED -> {
            SendToChatRefusal.Closed
        }

        problem.type == SendToChatProblems.MODULE_SWITCHED_OFF -> {
            SendToChatRefusal.SwitchedOff
        }

        problem.type == SendToChatProblems.MODULE_PERMISSION_TOO_LOW -> {
            SendToChatRefusal.CantPost
        }

        else -> {
            SendToChatRefusal.Failed(exception)
        }
    }
}

/** The problem types and reasons a send is refused with (packages/contracts/src/problem.ts and chat/routes.ts). */
private object SendToChatProblems {
    const val VALIDATION_FAILED = "/problems/validation-failed"
    const val LINK_NOT_AVAILABLE = "link-not-available"
    const val CONVERSATION_CLOSED = "/problems/conversation-closed"
    const val MODULE_SWITCHED_OFF = "/problems/module-switched-off"
    const val MODULE_PERMISSION_TOO_LOW = "/problems/module-permission-too-low"
}
