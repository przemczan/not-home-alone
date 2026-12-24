package com.nothomealone.chat.ui.pins

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.files.FileTransfers
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.FileDownloads
import com.nothomealone.chat.ui.chatAbout
import com.nothomealone.data.cache.LoadState
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Clock
import kotlin.time.Instant

/** The pinned messages of one chat: unpinning one, and showing one in the chat. */
class ConversationPinsViewModel(
    private val conversationId: String,
    private val repository: ChatRepository,
    fileTransfers: FileTransfers,
    private val messageJumps: MessageJumps,
    offlineState: OfflineState,
    private val clock: Clock,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    val downloads = FileDownloads(fileTransfers, viewModelScope, noticeChannel::send)

    val uiState: StateFlow<ConversationPinsUiState> =
        combine(
            chatAbout(repository, offlineState, conversationId),
            repository.pins(conversationId),
            downloads.saving,
            ::ConversationPinsUiState,
        ).stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationPinsUiState())

    /** Now, which the messages' times are told against. */
    fun now(): Instant = clock.now()

    /** "Try again". */
    suspend fun refresh() = repository.refreshPins(conversationId)

    fun onUnpin(message: Message) {
        viewModelScope.launch {
            try {
                repository.setPinned(conversationId, message.id, pinned = false)
                noticeChannel.send(ChatNotice.Unpinned)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(ChatNotice.Failed(exception))
            }
        }
    }

    /** The chat, shown next, goes to the message. */
    fun onShowInChat(messageId: String) = messageJumps.ask(conversationId, messageId)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationPinsUiState(
    val chat: ChatAbout = ChatAbout(),
    /** The latest pinned first. */
    val pins: LoadState<List<Pin>> = LoadState.Loading,
    /** The ids of the messages' files whose original is being saved. */
    val saving: Set<String> = emptySet(),
)
