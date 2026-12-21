package com.nothomealone.chat.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatDrafts
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ComposerDraft
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.StopTypingOnPost
import com.nothomealone.chat.data.TypingStore
import com.nothomealone.chat.data.readsFurther
import com.nothomealone.chat.data.unknownMemberIds
import com.nothomealone.chat.files.FileTransfers
import com.nothomealone.chat.files.SaveOutcome
import com.nothomealone.chat.upload.MAX_FILES_PER_MESSAGE
import com.nothomealone.chat.upload.PickedFile
import com.nothomealone.chat.upload.Upload
import com.nothomealone.chat.upload.UploadQueue
import com.nothomealone.chat.upload.UploadState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.ui.mentions.MentionValue
import com.nothomealone.ui.mentions.composerValue
import com.nothomealone.ui.mentions.storedText
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.NonCancellable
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
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * One conversation (design 7.2, 7.3): its messages, pins, read positions and who is typing, and the
 * composer's draft, kept in [ChatDrafts] so it outlives the screen. "New messages" goes above the
 * conversation's first unread message as it first loaded, and stays there for the visit, however much is
 * read meanwhile. While the screen is in front ([onResumed]) it marks the newest message read, as the web's
 * use-marking-read.ts. A failed change comes back as a [ChatNotice.Failed].
 *
 * Files picked for the message go to the [UploadQueue] at once and show in the composer's tray (design 7.5,
 * 7.6), at most [MAX_FILES_PER_MESSAGE]; the message is posted with them once every one is uploaded, and
 * by itself when the draft asks for it ([ComposerDraft.sendWhenUploaded]).
 *
 * A message's file is saved on the phone, or an image shared to another app, through [FileTransfers]
 * (design 7.7); the snackbar says where it went, or that it couldn't be saved.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class ConversationViewModel(
    private val conversationId: String,
    private val repository: ChatRepository,
    private val drafts: ChatDrafts,
    private val typingStore: TypingStore,
    private val uploadQueue: UploadQueue,
    private val fileTransfers: FileTransfers,
    private val clock: Clock,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val openedChannel = Channel<String>(Channel.BUFFERED)
    private val draftState = MutableStateFlow(drafts.draftOf(conversationId))
    private val resumed = MutableStateFlow(false)
    private val loadingOlder = MutableStateFlow(false)
    private val stopTypingOnPost = StopTypingOnPost(conversationId, typingStore)
    private var pages = 1

    // The draft as this view model last kept it, to tell a draft kept from elsewhere (share-in) from its own.
    private var keptDraft = draftState.value

    // Files picked whose copying into the cache hasn't finished: not in the tray yet, but they count, and
    // Send waits for them.
    private val adding = MutableStateFlow(0)

    // The uploads of a message being posted: out of the tray meanwhile, back in it if the post fails.
    private val posting = MutableStateFlow<Set<String>>(emptySet())

    // The files whose original is being saved, so a second tap doesn't save it twice.
    private val saving = MutableStateFlow<Set<String>>(emptySet())

    // Fixed once, from the conversation as first read after the screen opened (the web's
    // isFetchedAfterMount): a cached copy from an earlier visit may say everything was read. Null until
    // then and when everything was read.
    private val openedAt = clock.now()
    private val newMessagesFrom = MutableStateFlow<String?>(null)
    private var anchorFixed = false

    // The newest message marked read on this visit, which is sent once whatever the answer.
    private var markedId: String? = null

    // Whether a direct message is being opened from an avatar, so a second tap waits for it.
    private var openingDirectMessage = false

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The id of each direct message opened from a message's avatar, which the screen pushes at once. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    /** The composer's text and its reply or edit. */
    val draft: StateFlow<ComposerDraft> = draftState.asStateFlow()

    /** The upload tray, in the order the files were picked, without those of a message being posted. */
    val uploads: StateFlow<List<Upload>> =
        combine(uploadQueue.uploads(conversationId), posting) { uploads, posting -> uploads.filterNot { it.id in posting } }
            .stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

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
            newMessagesFrom,
            loadingOlder,
        ) { pins, readPositions, anchor, older -> Extras(pins, readPositions, anchor, older) }

    private val files =
        combine(uploads, adding, uploadQueue.maxFileSize, saving) { uploads, adding, maxFileSize, saving ->
            Files(uploads, adding > 0, maxFileSize, saving)
        }

    val uiState: StateFlow<ConversationUiState> =
        combine(conversation, messages, people, extras, files) { conversation, messages, people, extras, files ->
            if (people.loaded) reloadUnknownMembers(conversation, messages, extras.readPositions, people.members)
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
                uploads = files.uploads,
                filesComing = files.coming,
                maxFileSize = files.maxFileSize,
                saving = files.saving,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationUiState())

    init {
        // Reads the conversation again even when it is cached and nothing invalidated it, so the anchor is fixed.
        viewModelScope.launch { repository.refreshConversation(conversationId) }
        // Marks read only while in front: the state is watched only then.
        viewModelScope.launch {
            resumed.flatMapLatest { inFront -> if (inFront) uiState else emptyFlow() }.collect(::markReadIfFurther)
        }
        // A draft kept from elsewhere while the conversation is open, such as by share-in, is taken up.
        viewModelScope.launch {
            drafts.draftChanges(conversationId).collect { kept ->
                if (kept != (if (keptDraft.isEmpty) ComposerDraft() else keptDraft)) {
                    keptDraft = kept
                    draftState.value = kept
                }
            }
        }
        viewModelScope.launch { combine(draftState, uploads, ::Pair).collect { (draft, uploads) -> sendOnceUploaded(draft, uploads) } }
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

    /**
     * Send: posts the text and the tray's files, in the tray's order, as a reply when there is one, or saves
     * the edit, which carries no files. Only while [ComposerDraft.canSendWith] the tray. Once posted, the
     * queue lets the files go; a failure gives the draft and the files back.
     */
    fun onSend() {
        val sent = draftState.value
        val text = storedText(sent.value)
        val editing = sent.editing
        val tray = if (editing != null) emptyList() else uploads.value
        if (!sent.canSendWith(tray, filesComing = adding.value > 0) || (text.isEmpty() && tray.isEmpty())) return
        val uploadIds = tray.map { it.id }
        val fileIds = tray.mapNotNull { (it.state as? UploadState.Uploaded)?.fileId }
        val after = if (editing != null) sent.afterEdit() else ComposerDraft()
        keep(after)
        posting.update { it + uploadIds }
        viewModelScope.launch {
            uiState.value.viewerId?.let { typingStore.stopTyping(conversationId, it) }
            try {
                if (editing != null) {
                    repository.editMessage(conversationId, editing.id, text)
                } else {
                    repository.postMessage(conversationId, text, sent.replyTo?.id, fileIds)
                    // Even when the screen closes meanwhile, or the files would stay in the tray to be sent again.
                    if (uploadIds.isNotEmpty()) withContext(NonCancellable) { uploadQueue.sent(conversationId, uploadIds) }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                // Unless the member typed on meanwhile.
                if (draftState.value == after) keep(sent)
                noticeChannel.send(ChatNotice.Failed(exception))
            } finally {
                posting.update { it - uploadIds }
            }
        }
    }

    /**
     * Files picked in the attach sheet, or shared in: queued in the tray after what is there. Those past
     * [MAX_FILES_PER_MESSAGE] are left out, with a [ChatNotice.TooManyFiles]; files that can't be copied
     * into the cache come back as a [ChatNotice.FilesNotUsable].
     */
    fun onPicked(files: List<PickedFile>) {
        if (files.isEmpty()) return
        val room = (MAX_FILES_PER_MESSAGE - uploads.value.size - adding.value).coerceAtLeast(0)
        val taken = files.take(room)
        if (taken.size < files.size) noticeChannel.trySend(ChatNotice.TooManyFiles(MAX_FILES_PER_MESSAGE))
        if (taken.isEmpty()) return
        adding.update { it + taken.size }
        viewModelScope.launch {
            try {
                uploadQueue.add(conversationId, taken)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ChatNotice.FilesNotUsable)
            } finally {
                adding.update { it - taken.size }
            }
        }
    }

    /** The attach sheet's Camera found no camera app. */
    fun onNoCameraApp() {
        noticeChannel.trySend(ChatNotice.NoCameraApp)
    }

    /** A failed file's Retry. */
    fun onRetryUpload(uploadId: String) = uploadQueue.retry(uploadId)

    /** A file's X: cancels its upload, or takes it out of the tray. */
    fun onRemoveUpload(uploadId: String) = uploadQueue.remove(uploadId)

    /**
     * A file's row or video in a bubble, or the viewer's "Download original": saves the original, then says
     * where it went or that it couldn't be saved. A file already being saved isn't saved again.
     */
    fun onDownload(file: MessageFile) {
        if (file.id in saving.value) return
        saving.update { it + file.id }
        viewModelScope.launch {
            try {
                when (fileTransfers.save(file.url, file.name, file.mediaType)) {
                    SaveOutcome.Downloads -> {
                        noticeChannel.send(ChatNotice.Saved(inDownloads = true))
                    }

                    SaveOutcome.ChosenPlace -> {
                        noticeChannel.send(ChatNotice.Saved(inDownloads = false))
                    }

                    SaveOutcome.Cancelled -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ChatNotice.SaveFailed)
            } finally {
                saving.update { it - file.id }
            }
        }
    }

    /** The viewer's Share: hands the image's display copy, or the original when it has none, to the share sheet. */
    fun onShare(file: MessageFile) = change { fileTransfers.share(file.displayUrl ?: file.url, file.name) }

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

    /**
     * Another member's avatar by their message: their direct message, made when there is none yet, as the
     * conversations' Direct message sheet opens it. Taps while one opens are ignored; a failure names them.
     */
    fun onOpenDirectMessage(member: Member) {
        if (openingDirectMessage) return
        openingDirectMessage = true
        viewModelScope.launch {
            try {
                openedChannel.send(repository.openDirectMessage(member.id).id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ChatNotice.DirectMessageFailed(member.displayName))
            } finally {
                openingDirectMessage = false
            }
        }
    }

    // Kept in the store before the state, so whatever the new state sets off finds the store up to date.
    private fun keep(draft: ComposerDraft) {
        keptDraft = draft
        drafts.keep(conversationId, draft)
        draftState.value = draft
    }

    /** [ComposerDraft.sendWhenUploaded]: sends once every file is uploaded, or leaves it to the member once one failed. */
    private fun sendOnceUploaded(
        draft: ComposerDraft,
        uploads: List<Upload>,
    ) {
        // Files still being copied come into the tray later, which asks again then.
        if (!draft.sendWhenUploaded || draft.editing != null || uploads.isEmpty() || adding.value > 0) return
        when {
            uploads.any { it.state is UploadState.Failed } -> {
                keep(draft.copy(sendWhenUploaded = false))
            }

            uploads.all { it.state is UploadState.Uploaded } -> {
                keep(draft.copy(sendWhenUploaded = false))
                onSend()
            }
        }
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

    private data class Files(
        val uploads: List<Upload>,
        val coming: Boolean,
        val maxFileSize: Long?,
        val saving: Set<String>,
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
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
    /** Who is typing, in the order they started, never the viewer. */
    val typing: List<String> = emptyList(),
    /** The message "New messages" goes above, fixed for the visit; null when everything was read. */
    val newMessagesFrom: String? = null,
    /** Whether [newMessagesFrom] is known yet, so the list opens at it. */
    val anchorFixed: Boolean = false,
    val loadingOlder: Boolean = false,
    /** The composer's upload tray, in the order the files were picked. */
    val uploads: List<Upload> = emptyList(),
    /** Files picked are still being copied into the cache, before they join [uploads]: Send waits for them. */
    val filesComing: Boolean = false,
    /** The largest file the server takes, in bytes, once it said; null until then. */
    val maxFileSize: Long? = null,
    /** The ids of the messages' files whose original is being saved. */
    val saving: Set<String> = emptySet(),
)
