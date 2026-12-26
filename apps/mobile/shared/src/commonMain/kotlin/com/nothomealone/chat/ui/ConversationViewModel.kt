package com.nothomealone.chat.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.StopTypingOnPost
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.data.readsFurther
import com.nothomealone.chat.data.unknownMemberIds
import com.nothomealone.chat.ui.poll.OpenedPollEvent
import com.nothomealone.chat.ui.poll.PollForm
import com.nothomealone.chat.upload.FileMessages
import com.nothomealone.chat.upload.FilesBeingSent
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.files.CameraAnswer
import com.nothomealone.files.FileTransfers
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadQueue
import com.nothomealone.members.Member
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.composerValue
import com.nothomealone.ui.mentions.storedText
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
 * One conversation: its messages, pins, read positions and who is typing, and the
 * composer's draft, kept in [ChatDrafts] so it outlives the screen. "New messages" goes above the
 * conversation's first unread message as it first loaded, and stays there for the visit, however much is
 * read meanwhile. While the screen is in front ([onResumed]) it marks the newest message read, as the web's
 * use-marking-read.ts. A failed change comes back as a [ChatNotice.Failed].
 *
 * Picked files send themselves through [FileMessages], and what is typed goes on its own meanwhile.
 *
 * A message's file is saved on the phone, or an image shared to another app, through [FileDownloads].
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ConversationViewModel(
    private val conversationId: String,
    private val repository: ChatRepository,
    private val drafts: ChatDrafts,
    private val typingStore: TypingStore,
    private val uploadQueue: UploadQueue,
    private val fileMessages: FileMessages,
    fileTransfers: FileTransfers,
    private val messageJumps: MessageJumps,
    private val attachRequests: AttachRequests,
    private val lastUsedChat: LastUsedChat,
    appScope: AppScope,
    offlineState: OfflineState,
    private val clock: Clock,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val goneChannel = Channel<Unit>(Channel.BUFFERED)
    private val draftState = MutableStateFlow(drafts.draftOf(conversationId))
    private val resumed = MutableStateFlow(false)
    private val loadingOlder = MutableStateFlow(false)
    private val stopTypingOnPost = StopTypingOnPost(conversationId, typingStore)
    private var pages = 1

    // Fixed once, from the conversation as first read after the screen opened (the web's
    // isFetchedAfterMount): a cached copy from an earlier visit may say everything was read. Null until
    // then and when everything was read.
    private val openedAt = clock.now()
    private val newMessages = MutableStateFlow<NewMessages?>(null)
    private var anchorFixed = false

    // What was marked read on this visit, the newest message and the closed polls, sent once whatever the answer.
    private var marked: List<String> = emptyList()

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** A message's files saved on the phone, from its bubble or the viewer, and shared from the viewer. */
    val downloads = FileDownloads(fileTransfers, viewModelScope, noticeChannel::send)

    /** Another member's avatar by their message opens their direct message. */
    val directMessages = DirectMessageOpener(repository, viewModelScope, noticeChannel::send)

    private val pollFormState = MutableStateFlow<PollForm?>(null)

    /** The new poll being written, kept as the phone turns; null while none is. */
    val pollForm: StateFlow<PollForm?> = pollFormState.asStateFlow()

    private val pollEventState = MutableStateFlow<OpenedPollEvent?>(null)

    /** The new event form opened from a poll, as it was opened; null while none is. */
    val pollEvent: StateFlow<OpenedPollEvent?> = pollEventState.asStateFlow()

    private val votes = PollVotes(conversationId, repository, appScope, noticeChannel::send)

    /** The composer's text and its reply or edit. */
    val draft: StateFlow<ComposerDraft> = draftState.asStateFlow()

    /** The member left or deleted the conversation, so the screen goes back. */
    val gone: Flow<Unit> = goneChannel.receiveAsFlow()

    /** What the chat's options change. */
    val changes =
        ConversationChanges(repository, appScope, onNotice = noticeChannel::send, onGone = { goneChannel.send(Unit) })

    private val conversation =
        repository.conversation(conversationId).onEach { state ->
            // A cached copy whose reading again failed is the best there is.
            if (!anchorFixed && state is LoadState.Content && (state.loadedAt >= openedAt || state.staleError != null)) {
                anchorFixed = true
                newMessages.value = state.data.firstUnreadMessageId?.let { NewMessages(it, state.data.unreadCount) }
            }
        }

    private val messages =
        combine(
            repository
                .messages(conversationId) {
                    pages
                }.onEach { state -> if (state is LoadState.Content) stopTypingOnPost.onMessages(state.data.messages) },
            votes.onTheWay,
        ) { state, onTheWay -> if (state is LoadState.Content) state.copy(data = state.data.withVotes(onTheWay)) else state }

    private val people =
        combine(
            // The messages still show while the members fail to load, naming nobody.
            repository.members,
            repository.viewerId,
            repository.viewerId.flatMapLatest { typingStore.typingIn(conversationId, it) },
        ) { members, viewerId, typing ->
            People((members as? LoadState.Content)?.data.orEmpty(), members is LoadState.Content, viewerId, typing)
        }

    private val extras =
        combine(
            repository.pins(conversationId).map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.readPositions(conversationId).map { (it as? LoadState.Content)?.data.orEmpty() },
            newMessages,
            loadingOlder,
        ) { pins, readPositions, anchor, older -> Extras(pins, readPositions, anchor, older) }

    private val surroundings =
        combine(
            fileMessages.beingSent(conversationId),
            uploadQueue.maxFileSize,
            downloads.saving,
            offlineState.offline.map { it != null },
            combine(messageJumps.requestedIn(conversationId), attachRequests.requestedIn(conversationId), ::Requested),
        ) { beingSent, maxFileSize, saving, offline, requested -> Surroundings(beingSent, maxFileSize, saving, offline, requested) }

    val uiState: StateFlow<ConversationUiState> =
        combine(conversation, messages, people, extras, surroundings) { conversation, messages, people, extras, around ->
            if (people.loaded) reloadUnknownMembers(conversation, messages, extras.readPositions, people.members)
            ConversationUiState(
                conversation = conversation,
                messages = messages,
                pins = extras.pins,
                readPositions = extras.readPositions,
                members = people.members,
                viewerId = people.viewerId,
                typing = people.typing,
                newMessagesFrom = extras.newMessages?.fromId,
                newMessagesCount = extras.newMessages?.count ?: 0,
                anchorFixed = anchorFixed,
                loadingOlder = extras.loadingOlder,
                beingSent = around.beingSent,
                maxFileSize = around.maxFileSize,
                saving = around.saving,
                offline = around.offline,
                requestedMessageId = around.requested.messageId,
                attachRequested = around.requested.attach,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationUiState())

    init {
        // Reads the conversation again even when it is cached and nothing invalidated it, so the anchor is fixed.
        viewModelScope.launch { repository.refreshConversation(conversationId) }
        // Marks read only while in front: the state is watched only then.
        viewModelScope.launch {
            resumed.flatMapLatest { inFront -> if (inFront) uiState else emptyFlow() }.collect(::markReadIfFurther)
        }
        // Files a killed app left are posted from here on.
        viewModelScope.launch { fileMessages.watch(conversationId) }
    }

    /** Now, which the day separators are told against. */
    fun now(): Instant = clock.now()

    /** The screen came to the front: what is shown is read from now on. */
    fun onResumed() {
        lastUsedChat.onUsed(conversationId)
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

    /**
     * The list reached its oldest message: one more page, while there are older ones and none is loading. On the
     * way [far] back to one message it is twice as many each time, as every page is read again.
     */
    fun loadOlder(far: Boolean = false) {
        val loaded = (uiState.value.messages as? LoadState.Content)?.data ?: return
        if (!loaded.hasOlder || loadingOlder.value) return
        loadingOlder.value = true
        val before = pages
        pages = if (far) pages * 2 else pages + 1
        viewModelScope.launch {
            try {
                repository.refreshMessages(conversationId)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                pages = before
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

    /** Reply, from the actions or a swipe: the message answered shows over the text typed so far, an edit ending first. */
    fun onReply(message: Message) {
        val typed = draftState.value.let { if (it.editing != null) it.afterEdit() else it }
        keep(typed.copy(replyTo = message))
    }

    fun onCancelReply() = keep(draftState.value.copy(replyTo = null))

    /**
     * Edit: the message's text in the composer, each mention named by [nameOf]; what
     * was typed before waits until the edit ends.
     */
    fun onEdit(
        message: Message,
        nameOf: (memberId: String) -> String,
    ) = keep(draftState.value.editing(message, composerValue(message.text, nameOf)))

    /** The cross while editing: the message's text goes, as it was never the member's draft, and theirs comes back. */
    fun onCancelEdit() = keep(draftState.value.afterEdit())

    /** Send: posts the text, as a reply when there is one, or saves the edit. A failure gives the draft back. */
    fun onSend() {
        val sent = draftState.value
        val text = storedText(sent.value)
        val editing = sent.editing
        if (sent.value.isBlank || text.isEmpty()) return
        val after = if (editing != null) sent.afterEdit() else ComposerDraft()
        keep(after)
        viewModelScope.launch {
            uiState.value.viewerId?.let { typingStore.stopTyping(conversationId, it) }
            try {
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

    /**
     * Files picked in the attach panel send themselves, as the reply when one was started. Those past
     * [MAX_FILES_PER_MESSAGE] are left out, with a [ChatNotice.TooManyFiles]; files that can't be copied into
     * the cache come back as a [ChatNotice.FilesNotUsable].
     */
    fun onPicked(files: List<PickedFile>) {
        if (files.isEmpty()) return
        val replyTo = draftState.value.replyTo
        viewModelScope.launch {
            try {
                val leftOut = fileMessages.send(conversationId, files, replyToId = replyTo?.id)
                if (leftOut > 0) noticeChannel.send(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
                if (leftOut < files.size && replyTo != null && draftState.value.replyTo == replyTo) onCancelReply()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ChatNotice.FilesNotUsable)
            }
        }
    }

    /** The attach panel's Camera didn't open. */
    fun onCameraUnavailable(answer: CameraAnswer) {
        noticeChannel.trySend(ChatNotice.CameraUnavailable(answer))
    }

    /** "Try again" on a file that failed. */
    fun onRetryUpload(uploadId: String) = uploadQueue.retry(uploadId)

    /** "Try again" on the message with the files, once they are all uploaded and it couldn't be posted. */
    fun onRetryFiles() = fileMessages.tryAgain(conversationId)

    /** A file's cross: it isn't sent. */
    fun onRemoveUpload(uploadId: String) = uploadQueue.remove(uploadId)

    /** The list is on its way to the message another screen asked for. */
    fun onRequestTaken(messageId: String) = messageJumps.taken(conversationId, messageId)

    /** The attach panel another screen asked for is open. */
    fun onAttachRequestTaken() = attachRequests.taken(conversationId)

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

    /** Delete, once the member said yes; an edit of it in the composer goes too. */
    fun onDelete(message: Message) {
        if (draftState.value.editing?.id == message.id) keep(draftState.value.afterEdit())
        change { repository.deleteMessage(conversationId, message.id) }
    }

    /** "New poll" in the attach panel. */
    fun onNewPoll() {
        pollFormState.value = PollForm()
    }

    /** The poll's form was closed, and what was written goes with it. */
    fun onClosePollForm() {
        pollFormState.value = null
    }

    /** "Send the poll": posts it and closes the form, which stays as it was when something is wrong or it fails. */
    fun onSendPoll() {
        val form = pollFormState.value?.takeUnless { it.sending } ?: return
        val poll = form.checked() ?: return
        form.sending = true
        change {
            try {
                repository.postPoll(conversationId, poll)
                pollFormState.compareAndSet(form, null)
            } finally {
                form.sending = false
            }
        }
    }

    /** A tap on an option of a message's poll: votes for it, or takes that back. */
    fun onVote(
        message: Message,
        optionId: String,
    ) {
        uiState.value.viewerId?.let { votes.onVote(message, it, optionId) }
    }

    /** "Close the poll", once the member said yes. */
    fun onClosePoll(message: Message) = change { repository.closePoll(conversationId, message.id) }

    /** "Make an event" opened its form, or it closed: null. */
    fun onPollEvent(opened: OpenedPollEvent?) {
        pollEventState.value = opened
    }

    // Kept in the store before the state, so whatever the new state sets off finds the store up to date.
    private fun keep(draft: ComposerDraft) {
        drafts.keep(conversationId, draft)
        draftState.value = draft
    }

    /**
     * Marks the newest message read, and again when a poll shown is closed: a poll may close long after its message
     * was read, and reading marks its notification read.
     */
    private suspend fun markReadIfFurther(state: ConversationUiState) {
        // Read before the anchor is fixed, the conversation would load again with nothing unread.
        if (!state.anchorFixed) return
        val conversation = (state.conversation as? LoadState.Content)?.data ?: return
        val shown = (state.messages as? LoadState.Content)?.data?.messages ?: return
        val newest = shown.lastOrNull()?.id ?: return
        val closedPolls = shown.filter { it.poll?.closed == true }.map { it.id }
        val reading = listOf(newest) + closedPolls
        if (reading == marked || (closedPolls.isEmpty() && !readsFurther(shown, conversation.lastReadMessageId))) return
        marked = reading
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

    /** Typing and reloading the members are hints: a failure of either isn't the member's to hear about. */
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

    /**
     * Loads the members again when the conversation's members, a message's author or a read position names
     * one the loaded list doesn't hold; the repository does it once for each id.
     */
    private fun reloadUnknownMembers(
        conversation: LoadState<Conversation>,
        messages: LoadState<ConversationMessages>,
        readPositions: List<ReadPosition>,
        members: List<Member>,
    ) {
        val named =
            sequence {
                (conversation as? LoadState.Content)?.data?.let { yieldAll(it.memberIds) }
                (messages as? LoadState.Content)?.data?.messages?.let { list -> yieldAll(list.map { it.authorId }) }
                yieldAll(readPositions.map { it.memberId })
            }
        val unknown = unknownMemberIds(named, members)
        if (unknown.isNotEmpty()) quietly { repository.reloadMembersFor(unknown) }
    }

    private data class People(
        val members: List<Member>,
        /** Whether [members] is the loaded list, rather than nothing while it loads or fails. */
        val loaded: Boolean,
        val viewerId: String?,
        val typing: List<String>,
    )

    /** Where "New messages" goes, and how many there were, as the conversation opened. */
    private data class NewMessages(
        val fromId: String,
        val count: Int,
    )

    private data class Surroundings(
        val beingSent: FilesBeingSent,
        val maxFileSize: Long?,
        val saving: Set<String>,
        val offline: Boolean,
        val requested: Requested,
    )

    /** What another screen asked the chat to open with. */
    private data class Requested(
        val messageId: String?,
        val attach: Boolean,
    )

    private data class Extras(
        val pins: List<Pin>,
        val readPositions: List<ReadPosition>,
        val newMessages: NewMessages?,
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
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
    /** Who is typing, in the order they started, never the viewer. */
    val typing: List<String> = emptyList(),
    /** The message "New messages" goes above, fixed for the visit; null when everything was read. */
    val newMessagesFrom: String? = null,
    /** How many messages were unread as the conversation opened. */
    val newMessagesCount: Int = 0,
    /** Whether [newMessagesFrom] is known yet; the newest message is marked read only then. */
    val anchorFixed: Boolean = false,
    val loadingOlder: Boolean = false,
    /** The files on their way, at the list's end. */
    val beingSent: FilesBeingSent = FilesBeingSent(),
    /** The largest file the server takes, in bytes, once it said; null until then. */
    val maxFileSize: Long? = null,
    /** The ids of the messages' files whose original is being saved. */
    val saving: Set<String> = emptySet(),
    val offline: Boolean = false,
    /** The message another screen asked to see here, such as a search result; null for none. */
    val requestedMessageId: String? = null,
    /** Another screen asked to send a file from here. */
    val attachRequested: Boolean = false,
)
