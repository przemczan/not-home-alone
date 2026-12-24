package com.nothomealone.chat.ui.share

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.upload.FileDescription
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadFileStore
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Whether the member may send what was shared into chat. */
enum class ChatAccess {
    /** The modules haven't loaded yet. */
    Checking,

    /** Chat is on, and the member may write in it. */
    Allowed,

    /** Chat is off for the member, or they may only read it: no conversation shows. */
    Unavailable,
}

/**
 * Chat's [ChatAccess] from the enabled [modules] and the member's [permission] on chat. With the modules
 * failing to load it is [ChatAccess.Allowed]: the conversations then say where the member may post, and
 * the server refuses the rest.
 */
fun chatAccessOf(
    modules: LoadState<Set<String>>,
    permission: ModulePermission?,
): ChatAccess =
    when (modules) {
        LoadState.Loading -> {
            ChatAccess.Checking
        }

        is LoadState.Error -> {
            ChatAccess.Allowed
        }

        is LoadState.Content -> {
            when {
                ModuleKeys.CHAT !in modules.data -> ChatAccess.Unavailable

                permission == ModulePermission.Edit -> ChatAccess.Allowed

                permission == ModulePermission.View -> ChatAccess.Unavailable

                // The permission follows the keys from the same answer.
                else -> ChatAccess.Checking
            }
        }
    }

/** A shared file, with its name, kind and size as read from the app that shared it. */
data class SharedFile(
    val file: PickedFile,
    val description: FileDescription,
)

/** What is coming, as the top of Send to shows it: the files that could be read, and the text. */
data class SharedItems(
    val files: List<SharedFile>,
    val text: String?,
)

/**
 * Send to: the share waiting in the [ShareInbox], described through the [UploadFileStore];
 * the conversations the member may post in, the one used last first and chosen until they pick another.
 *
 * Send hands the files and the message to [FileMessages], which posts them once every file is uploaded, apart
 * from what the member has typed there; files past [MAX_FILES_PER_MESSAGE] are left out, the share staying when
 * that leaves none. Text alone is posted at once. Either way the share is done, and [opened] names the
 * conversation to open.
 *
 * The cross and back drop the share, and the activity goes back to the app that shared. Files that can't be
 * read or copied, more files than a message takes and a failed post come back as [notices].
 */
class SendToViewModel(
    private val inbox: ShareInbox,
    private val repository: ChatRepository,
    private val fileMessages: FileMessages,
    private val fileStore: UploadFileStore,
    lastUsedChat: LastUsedChat,
    access: Flow<ChatAccess>,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val openedChannel = Channel<String>(Channel.BUFFERED)
    private val items = MutableStateFlow<SharedItems?>(null)
    private val picked = MutableStateFlow<String?>(null)
    private val sending = MutableStateFlow(false)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The conversation the share went to, which the screen opens at once. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    val uiState: StateFlow<SendToUiState> =
        combine(
            items,
            access,
            ChatsToSendToSource(repository, lastUsedChat).chats,
            picked,
            sending,
            ::SendToUiState,
        ).stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SendToUiState())

    init {
        // A share delivered while the screen shows replaces the one shown; the inbox emptied as the share
        // goes changes nothing here.
        viewModelScope.launch {
            inbox.pending.filterNotNull().collect { share ->
                picked.value = null
                items.value = null
                if (share.leftOut > 0) noticeChannel.send(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
                items.value = describe(share)
            }
        }
    }

    /** "Try again" on the conversations. */
    suspend fun refresh() = repository.refreshConversations()

    /** A conversation's row: the one the share goes to. */
    fun onPick(conversationId: String) {
        picked.value = conversationId
    }

    /** Send, with [message] as the member left it in the field; only while [SendToUiState.canSend] it. */
    fun onSend(message: String) {
        val state = uiState.value
        val conversationId = state.chosen?.id ?: return
        val shared = state.items ?: return
        val text = message.trim()
        if (!state.canSend(text)) return
        sending.value = true
        viewModelScope.launch {
            try {
                val went =
                    if (shared.files.isEmpty()) {
                        repository.postMessage(conversationId, text, replyToId = null)
                        true
                    } else {
                        sendFiles(conversationId, shared.files.map { it.file }, text)
                    }
                if (went) {
                    inbox.settle()
                    openedChannel.send(conversationId)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(if (shared.files.isEmpty()) ChatNotice.Failed(exception) else ChatNotice.SharedFilesNotUsable)
            } finally {
                sending.value = false
            }
        }
    }

    /** The cross, or back: the share goes unsent. */
    fun onClose() = inbox.dismiss()

    /** "Go to Today" with nowhere to send the share: it goes unsent, and the member stays in the app. */
    fun onGoToToday() = inbox.settle()

    /** Sends [files] with [text]; false when the chat's message has no room for any, so the share stays. */
    private suspend fun sendFiles(
        conversationId: String,
        files: List<PickedFile>,
        text: String,
    ): Boolean {
        val leftOut = fileMessages.send(conversationId, files, text)
        if (leftOut > 0) noticeChannel.send(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
        return leftOut < files.size
    }

    /** The share's files as read now, while the grant the app that shared gave holds; those that can't be read are left out. */
    private suspend fun describe(share: SharedContent): SharedItems {
        val described =
            share.files.mapNotNull { file ->
                try {
                    SharedFile(file, fileStore.describe(file))
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    null
                }
            }
        if (described.size < share.files.size) noticeChannel.send(ChatNotice.SharedFilesNotUsable)
        return SharedItems(described, share.text)
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class SendToUiState(
    /** What is coming; null while the files are read. */
    val items: SharedItems? = null,
    val access: ChatAccess = ChatAccess.Checking,
    val chats: ChatsToSendTo = ChatsToSendTo(),
    /** The conversation the member picked; null until they pick one. */
    val picked: String? = null,
    /** Send was tapped and the files are being copied, or the text posted. */
    val sending: Boolean = false,
) {
    /** Where Send posts; null when no conversation takes it. */
    val chosen: Conversation? = chats.chosen(picked)

    /** Chat isn't open to the member, or no chat takes anything from them. */
    val nowhereToSend: Boolean = access == ChatAccess.Unavailable || chats.loaded?.isEmpty() == true

    /** Whether Send is on with [message] typed: there is a conversation, and files or text to send. */
    fun canSend(message: String): Boolean {
        val shared = items ?: return false
        return access == ChatAccess.Allowed && !sending && chosen != null && (shared.files.isNotEmpty() || message.isNotBlank())
    }
}
