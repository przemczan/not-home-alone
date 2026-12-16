package com.nothomealone.chat.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.MentionValue
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.StopTypingOnPost
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.data.composerValue
import com.nothomealone.chat.data.readsFurther
import com.nothomealone.chat.data.storedText
import com.nothomealone.data.cache.LoadState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * One conversation (design 7.2, 7.3): its messages, pins, read positions and who is typing, and the
 * composer's draft, kept in [ChatDrafts] so it outlives the screen. "New messages" goes above the
 * conversation's first unread message as it first loaded, and stays there for the visit, however much is
 * read meanwhile. While the screen is in front ([onResumed]) it marks the newest message read, as the web's
 * use-marking-read.ts. A failed change comes back as a [ChatNotice.Failed].
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ConversationViewModel(
    private val conversationId: String,
    private val repository: ChatRepository,
    private val drafts: ChatDrafts,
    private val typingStore: TypingStore,
    private val clock: Clock,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val draftState = MutableStateFlow(drafts.draftOf(conversationId))
    private val resumed = MutableStateFlow(false)
    private val loadingOlder = MutableStateFlow(false)
    private val stopTypingOnPost = StopTypingOnPost(conversationId, typingStore)
    private var pages = 1

    // Fixed once, from the conversation as first read after the screen opened (the web's
    // isFetchedAfterMount): a cached copy from an earlier visit may say everything was read. Null until
    // then and when everything was read.
    private val openedAt = clock.now()
    private val newMessagesFrom = MutableStateFlow<String?>(null)
    private var anchorFixed = false

    // The newest message marked read on this visit, which is sent once whatever the answer.
    private var markedId: String? = null

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The composer's text and its reply or edit. */
    val draft: StateFlow<ComposerDraft> = draftState.asStateFlow()

    private val conversation =
        repository.conversation(conversationId).onEach { state ->
            // A cached copy whose reading again failed is the best there is.
            if (!anchorFixed && state is LoadState.Content && (state.loadedAt >= openedAt || state.staleError != null)) {
                anchorFixed = true
                newMessagesFrom.value = state.data.firstUnreadMessageId
            }
        }

    private val messages =
        repository
            .messages(conversationId) {
                pages
            }.onEach { state -> if (state is LoadState.Content) stopTypingOnPost.onMessages(state.data.messages) }

    private val people =
        combine(
            // The messages still show while the members fail to load, naming nobody.
            repository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.viewerId,
            repository.viewerId.flatMapLatest { typingStore.typingIn(conversationId, it) },
        ) { members, viewerId, typing -> People(members, viewerId, typing) }

    private val extras =
        combine(
            repository.pins(conversationId).map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.readPositions(conversationId).map { (it as? LoadState.Content)?.data.orEmpty() },
            newMessagesFrom,
            loadingOlder,
        ) { pins, readPositions, anchor, older -> Extras(pins, readPositions, anchor, older) }

    val uiState: StateFlow<ConversationUiState> =
        combine(conversation, messages, people, extras) { conversation, messages, people, extras ->
            ConversationUiState(
                conversation = conversation,
                messages = messages,
                pins = extras.pins,
                readPositions = extras.readPositions,
                members = people.members,
                viewerId = people.viewerId,
                typing = people.typing,
                newMessagesFrom = extras.newMessagesFrom,
                anchorFixed = anchorFixed,
                loadingOlder = extras.loadingOlder,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationUiState())

    init {
        // Reads the conversation again even when it is cached and nothing invalidated it, so the anchor is fixed.
        viewModelScope.launch { repository.refreshConversation(conversationId) }
        // Marks read only while in front: the state is watched only then.
        viewModelScope.launch {
            resumed.flatMapLatest { inFront -> if (inFront) uiState else emptyFlow() }.collect(::markReadIfFurther)
        }
    }

    /** Now, which the day separators are told against. */
    fun now(): Instant = clock.now()

    /** The screen came to the front: what is shown is read from now on. */
    fun onResumed() {
        resumed.value = true
    }

    fun onPaused() {
        resumed.value = false
    }

    /** "Try again" on the conversation or its messages. */
    suspend fun refresh() {
        repository.refreshConversation(conversationId)
        repository.refreshMessages(conversationId)
    }

    /** The list reached its oldest message: one more page, while there are older ones and none is loading. */
    fun loadOlder() {
        val loaded = (uiState.value.messages as? LoadState.Content)?.data ?: return
        if (!loaded.hasOlder || loadingOlder.value) return
        loadingOlder.value = true
        pages++
        viewModelScope.launch {
            try {
                repository.refreshMessages(conversationId)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                pages--
                noticeChannel.send(ChatNotice.Failed(exception))
            } finally {
                loadingOlder.value = false
            }
        }
    }

    /** The composer's text changed; the others see the member typing, as often as the repository tells it. */
    fun onValueChange(value: MentionValue) {
        val typed = value.text != draftState.value.value.text && !value.isBlank
        keep(draftState.value.copy(value = value))
        if (typed) quietly { repository.sendTyping(conversationId) }
    }

    /** Reply, from the actions or a swipe: the reply strip over the text typed so far, an edit ending first. */
    fun onReply(message: Message) {
        val typed = draftState.value.let { if (it.editing != null) it.afterEdit() else it }
        keep(typed.copy(replyTo = message))
    }

    fun onCancelReply() = keep(draftState.value.copy(replyTo = null))

    /**
     * Edit: the message's text in the composer, each mention named by [nameOf], under the edit strip; what
     * was typed before waits until the edit ends.
     */
    fun onEdit(
        message: Message,
        nameOf: (memberId: String) -> String,
    ) = keep(draftState.value.editing(message, composerValue(message.text, nameOf)))

    /** The edit strip's X: the message's text goes, as it was never the member's draft, and theirs comes back. */
    fun onCancelEdit() = keep(draftState.value.afterEdit())

    /** Send: posts the text, as a reply when there is one, or saves the edit; a failure gives the draft back. */
    fun onSend() {
        val sent = draftState.value
        val text = storedText(sent.value)
        if (text.isEmpty()) return
        val after = if (sent.editing != null) sent.afterEdit() else ComposerDraft()
        keep(after)
        viewModelScope.launch {
            uiState.value.viewerId?.let { typingStore.stopTyping(conversationId, it) }
            try {
                val editing = sent.editing
                if (editing != null) {
                    repository.editMessage(conversationId, editing.id, text)
                } else {
                    repository.postMessage(conversationId, text, sent.replyTo?.id)
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                // Unless the member typed on meanwhile.
                if (draftState.value == after) keep(sent)
                noticeChannel.send(ChatNotice.Failed(exception))
            }
        }
    }

    /** A reaction chip or a quick reaction: gives [emoji], or takes the member's own back. */
    fun onToggleReaction(
        message: Message,
        emoji: String,
    ) {
        val viewerId = uiState.value.viewerId
        val given =
            message.reactions
                .firstOrNull { it.emoji == emoji }
                ?.memberIds
                ?.contains(viewerId) == true
        change { repository.setReaction(conversationId, message.id, emoji, given = !given) }
    }

    fun onTogglePin(message: Message) = change { repository.setPinned(conversationId, message.id, pinned = message.pinned == null) }

    /** The delete dialog's "Delete"; an edit of it in the composer goes too. */
    fun onDelete(message: Message) {
        if (draftState.value.editing?.id == message.id) keep(draftState.value.afterEdit())
        change { repository.deleteMessage(conversationId, message.id) }
    }

    private fun keep(draft: ComposerDraft) {
        draftState.value = draft
        drafts.keep(conversationId, draft)
    }

    private suspend fun markReadIfFurther(state: ConversationUiState) {
        // Read before the anchor is fixed, the conversation would load again with nothing unread.
        if (!state.anchorFixed) return
        val conversation = (state.conversation as? LoadState.Content)?.data ?: return
        val shown = (state.messages as? LoadState.Content)?.data?.messages ?: return
        val newest = shown.lastOrNull()?.id ?: return
        if (newest == markedId || !readsFurther(shown, conversation.lastReadMessageId)) return
        markedId = newest
        try {
            repository.markRead(conversationId, newest)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // Read again on the next visit; the member isn't told, as nothing they did failed.
        }
    }

    private fun change(action: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ChatNotice.Failed(exception))
            }
        }
    }

    /** Typing is a hint: a failure to tell it isn't the member's to hear about. */
    private fun quietly(action: suspend () -> Unit) {
        viewModelScope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
            }
        }
    }

    private data class People(
        val members: List<ChatMember>,
        val viewerId: String?,
        val typing: List<String>,
    )

    private data class Extras(
        val pins: List<Pin>,
        val readPositions: List<ReadPosition>,
        val newMessagesFrom: String?,
        val loadingOlder: Boolean,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationUiState(
    val conversation: LoadState<Conversation> = LoadState.Loading,
    val messages: LoadState<ConversationMessages> = LoadState.Loading,
    /** The latest pinned first; empty until loaded. */
    val pins: List<Pin> = emptyList(),
    val readPositions: List<ReadPosition> = emptyList(),
    /** Every member of the family, removed ones too; empty until loaded. */
    val members: List<ChatMember> = emptyList(),
    val viewerId: String? = null,
    /** Who is typing, in the order they started, never the viewer. */
    val typing: List<String> = emptyList(),
    /** The message "New messages" goes above, fixed for the visit; null when everything was read. */
    val newMessagesFrom: String? = null,
    /** Whether [newMessagesFrom] is known yet, so the list opens at it. */
    val anchorFixed: Boolean = false,
    val loadingOlder: Boolean = false,
)
