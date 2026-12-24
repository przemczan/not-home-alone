package com.nothomealone.chat.ui.search

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlin.time.Clock
import kotlin.time.Instant

/** Search messages: the text typed looked for in every chat the member sees, and a message found shown in its chat. */
class MessageSearchViewModel(
    repository: ChatRepository,
    private val messageJumps: MessageJumps,
    offlineState: OfflineState,
    private val clock: Clock,
) : ViewModel() {
    val search = messageSearch(repository, viewModelScope)

    val uiState: StateFlow<MessageSearchUiState> =
        combine(
            search.state,
            repository.conversations.map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.viewerId,
            offlineState.offline.map { it != null },
        ) { search, conversations, members, viewerId, offline ->
            MessageSearchUiState(search, conversations, members, viewerId, offline)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), MessageSearchUiState())

    /** Now, which the results' times are told against. */
    fun now(): Instant = clock.now()

    /** The message's chat, opened next, goes to it. */
    fun onOpen(message: Message) = messageJumps.ask(message.conversationId, message.id)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class MessageSearchUiState(
    val search: PagedSearchState<Message> = PagedSearchState.NothingTyped,
    /** The chats that name where a message is; empty until loaded, as are the [members]. */
    val conversations: List<Conversation> = emptyList(),
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
    val offline: Boolean = false,
)
