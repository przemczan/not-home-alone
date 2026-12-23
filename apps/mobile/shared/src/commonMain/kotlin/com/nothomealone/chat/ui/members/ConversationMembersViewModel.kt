package com.nothomealone.chat.ui.members

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.ChatNotice
import com.nothomealone.chat.ui.ConversationChanges
import com.nothomealone.chat.ui.DirectMessageOpener
import com.nothomealone.chat.ui.chatAbout
import com.nothomealone.di.AppScope
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn

/** Who is in one chat, adding members to it, and what else its options change. */
class ConversationMembersViewModel(
    private val conversationId: String,
    private val repository: ChatRepository,
    appScope: AppScope,
    offlineState: OfflineState,
    /** Whether the viewer may open the members' own pages; anyone else gets to the direct message instead. */
    mayOpenPages: Flow<Boolean>,
) : ViewModel() {
    private val noticeChannel = Channel<ChatNotice>(Channel.BUFFERED)
    private val goneChannel = Channel<Unit>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ChatNotice> = noticeChannel.receiveAsFlow()

    /** The member left or deleted the chat, so the screen leaves it. */
    val gone: Flow<Unit> = goneChannel.receiveAsFlow()

    val directMessages = DirectMessageOpener(repository, viewModelScope, noticeChannel::send)

    /** What the chat's options change. */
    val changes =
        ConversationChanges(repository, appScope, onNotice = noticeChannel::send, onGone = { goneChannel.send(Unit) })

    val uiState: StateFlow<ConversationMembersUiState> =
        combine(chatAbout(repository, offlineState, conversationId), mayOpenPages, ::ConversationMembersUiState)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationMembersUiState())

    /** "Try again". */
    suspend fun refresh() {
        repository.refreshConversation(conversationId)
        repository.refreshMembers()
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationMembersUiState(
    val chat: ChatAbout = ChatAbout(),
    val mayOpenPages: Boolean = false,
)
