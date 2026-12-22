package com.nothomealone.chat.ui.share

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.orderConversations
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.upload.FileDescription
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.chat.upload.UploadFileStore
import com.nothomealone.chat.upload.UploadQueue
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.mentions.MentionValue
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/** Whether the member may send what was shared into chat (design 7.8). */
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
 * Send to (design 7.8): the share waiting in the [ShareInbox], described through the [UploadFileStore];
 * the conversations the member may post in, General first and then by latest message; and the one chosen.
 *
 * Send with files queues them in the chosen conversation's tray and keeps the message as its draft, to go
 * by itself once every file is uploaded ([ComposerDraft.sendWhenUploaded]). When the conversation already
 * holds a draft or files of the member's, the message joins them and waits for the member's own Send, so
 * nothing they left there goes unseen; and files past [MAX_FILES_PER_MESSAGE] in the tray are left out,
 * the share staying when that leaves nothing to send. Text alone is posted at once. Either way the share
 * is done, and [opened] names the conversation to open.
 *
 * Close and back drop the share, and the activity goes back to the app that shared. Files that can't be
 * read or copied, more files than a message takes and a failed post come back as [notices].
 */
class SendToViewModel(
    private val inbox: ShareInbox,
    private val repository: ChatRepository,
    private val drafts: ChatDrafts,
    private val uploadQueue: UploadQueue,
    private val fileStore: UploadFileStore,
    access: Flow<ChatAccess>,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val openedChannel = Channel<String>(Channel.BUFFERED)
    private val items = MutableStateFlow<SharedItems?>(null)
    private val selected = MutableStateFlow<String?>(null)
    private val sending = MutableStateFlow(false)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The conversation the share went to, which the screen opens at once. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    private val conversations =
        combine(
            repository.conversations.map(::postable),
            // The rows still show while the members fail to load, naming nobody.
            repository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.viewerId,
        ) { conversations, members, viewerId -> Audience(conversations, members, viewerId) }

    private val choice = combine(selected, sending) { selected, sending -> Choice(selected, sending) }

    val uiState: StateFlow<SendToUiState> =
        combine(items, access, conversations, choice) { items, access, audience, choice ->
            SendToUiState(
                items = items,
                access = access,
                conversations = audience.conversations,
                members = audience.members,
                viewerId = audience.viewerId,
                selected = choice.selected,
                sending = choice.sending,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SendToUiState())

    init {
        // A share delivered while the screen shows replaces the one shown; the inbox emptied as the share
        // goes changes nothing here.
        viewModelScope.launch {
            inbox.pending.filterNotNull().collect { share ->
                selected.value = null
                items.value = null
                if (share.leftOut > 0) noticeChannel.send(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
                items.value = describe(share)
            }
        }
    }

    /** "Try again" on the conversations. */
    suspend fun refresh() = repository.refreshConversations()

    /** A conversation's row: the one the share goes to. */
    fun onSelect(conversationId: String) {
        selected.value = conversationId
    }

    /** Send, with [message] as the member left it in the field; only while [SendToUiState.canSend] it. */
    fun onSend(message: String) {
        val state = uiState.value
        val conversationId = state.selected ?: return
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
                        queue(conversationId, shared.files.map { it.file }, text)
                    }
                if (went) {
                    inbox.sent()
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

    /** Close, or back: the share goes unsent. */
    fun onClose() = inbox.dismiss()

    /**
     * Queues [files] in [conversationId]'s tray, then keeps [text] as its draft, as the class says, with a
     * [ChatNotice.TooManyFiles] when some are left out. False when nothing goes, a full tray and no text,
     * so the share stays for another conversation.
     */
    private suspend fun queue(
        conversationId: String,
        files: List<PickedFile>,
        text: String,
    ): Boolean {
        val tray = uploadQueue.uploads(conversationId).first()
        val room = (MAX_FILES_PER_MESSAGE - tray.size).coerceAtLeast(0)
        val taken = files.take(room)
        if (taken.size < files.size) noticeChannel.send(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
        if (taken.isEmpty() && text.isEmpty()) return false
        if (taken.isNotEmpty()) uploadQueue.add(conversationId, taken)
        val kept = drafts.draftOf(conversationId).let { if (it.editing != null) it.afterEdit() else it }
        val untouched = kept.isEmpty && tray.isEmpty()
        val value =
            when {
                text.isEmpty() -> kept.value
                kept.value.isBlank -> MentionValue(text)
                else -> MentionValue(kept.value.text.trimEnd() + "\n" + text, kept.value.mentions)
            }
        drafts.keep(conversationId, kept.copy(value = value, sendWhenUploaded = untouched))
        return true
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

    private data class Audience(
        val conversations: LoadState<List<Conversation>>,
        val members: List<Member>,
        val viewerId: String?,
    )

    private data class Choice(
        val selected: String?,
        val sending: Boolean,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The conversations the member may post in, in the list's order: none is closed or read only. */
internal fun postable(state: LoadState<List<Conversation>>): LoadState<List<Conversation>> =
    when (state) {
        is LoadState.Content -> state.copy(data = orderConversations(state.data.filter { it.can.post && !it.closed }))
        is LoadState.Error, LoadState.Loading -> state
    }

data class SendToUiState(
    /** What is coming; null while the files are read. */
    val items: SharedItems? = null,
    val access: ChatAccess = ChatAccess.Checking,
    /** The conversations the member may post in, General first, then by latest message. */
    val conversations: LoadState<List<Conversation>> = LoadState.Loading,
    /** Every member of the family, removed ones too; empty until loaded. */
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
    /** The conversation chosen, null until one is. */
    val selected: String? = null,
    /** Send was tapped and the files are being copied, or the text posted. */
    val sending: Boolean = false,
) {
    /** Whether Send is on with [message] typed: a conversation is chosen, and there are files or text to send. */
    fun canSend(message: String): Boolean {
        val shared = items ?: return false
        val conversations = (conversations as? LoadState.Content)?.data.orEmpty()
        return access == ChatAccess.Allowed &&
            !sending &&
            conversations.any { it.id == selected } &&
            (shared.files.isNotEmpty() || message.isNotBlank())
    }
}
