package com.nothomealone.chat.ui.files

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.AttachRequests
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.ConversationFileGroup
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.files.FileTransfers
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.FileDownloads
import com.nothomealone.chat.ui.chatAbout
import com.nothomealone.chat.ui.search.PagedSearchState
import com.nothomealone.chat.ui.search.fileSearch
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlin.time.Clock
import kotlin.time.Instant

/** The files sent in one chat: pictures and the rest, each a page at a time, or those whose name has what is typed. */
class ConversationFilesViewModel(
    private val conversationId: String,
    repository: ChatRepository,
    fileTransfers: FileTransfers,
    private val messageJumps: MessageJumps,
    private val attachRequests: AttachRequests,
    offlineState: OfflineState,
    private val clock: Clock,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    val downloads = FileDownloads(fileTransfers, viewModelScope, noticeChannel::send)

    private val photos = fileSearch(repository, viewModelScope, conversationId, ConversationFileGroup.PhotosAndVideos, listsAll = true)
    private val others = fileSearch(repository, viewModelScope, conversationId, ConversationFileGroup.OtherFiles, listsAll = true)

    val uiState: StateFlow<ConversationFilesUiState> =
        combine(
            chatAbout(repository, offlineState, conversationId),
            photos.state,
            others.state,
            downloads.saving,
            ::ConversationFilesUiState,
        ).stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationFilesUiState())

    /** Now, which the files' times are told against. */
    fun now(): Instant = clock.now()

    fun onQuery(text: String) {
        photos.onQuery(text)
        others.onQuery(text)
    }

    /** "Try again" on whichever part failed. */
    fun onRetry() {
        photos.retry()
        others.retry()
    }

    /** The member came back to the screen: files may have been sent meanwhile. */
    fun refresh() {
        photos.refresh()
        others.refresh()
    }

    fun onLoadMorePhotos() = photos.loadMore()

    fun onLoadMoreOthers() = others.loadMore()

    /** The chat, shown next, goes to the message. */
    fun onShowInChat(messageId: String) = messageJumps.ask(conversationId, messageId)

    /** The chat, shown next, opens its attach panel. */
    fun onSendFile() = attachRequests.ask(conversationId)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationFilesUiState(
    val chat: ChatAbout = ChatAbout(),
    val photos: PagedSearchState<ConversationFile> = PagedSearchState.NothingTyped,
    val others: PagedSearchState<ConversationFile> = PagedSearchState.NothingTyped,
    /** The ids of the files whose original is being saved. */
    val saving: Set<String> = emptySet(),
) {
    /** Why either part failed to load, or null. */
    val failure: Exception? get() = ((photos as? PagedSearchState.Failed) ?: (others as? PagedSearchState.Failed))?.cause

    /** Both parts, once both are loaded. */
    internal val found: FoundFiles?
        get() {
            val photos = photos as? PagedSearchState.Found ?: return null
            val others = others as? PagedSearchState.Found ?: return null
            return FoundFiles(photos, others)
        }
}

/** The files found, in the two parts they show in. */
internal class FoundFiles(
    val photos: PagedSearchState.Found<ConversationFile>,
    val others: PagedSearchState.Found<ConversationFile>,
) {
    /** What was typed; empty when these are all the files there are. */
    val query: String get() = photos.query
    val total: Int get() = photos.total + others.total
    val noneSentYet: Boolean get() = total == 0 && query.isEmpty()
}
