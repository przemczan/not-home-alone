package com.nothomealone.chat.ui.search

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageJumps
import com.nothomealone.chat.ui.ChatAbout
import com.nothomealone.chat.ui.chatAbout
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlin.time.Clock
import kotlin.time.Instant

/** Searching one chat: the text typed looked for in its messages and in its files' names, and what is found shown in the chat. */
class ConversationSearchViewModel(
    private val conversationId: String,
    repository: ChatRepository,
    private val messageJumps: MessageJumps,
    offlineState: OfflineState,
    private val clock: Clock,
) : ViewModel() {
    private val messages = messageSearch(repository, viewModelScope, conversationId)
    private val files = fileSearch(repository, viewModelScope, conversationId)

    val uiState: StateFlow<ConversationSearchUiState> =
        combine(chatAbout(repository, offlineState, conversationId), messages.state, files.state, ::ConversationSearchUiState)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ConversationSearchUiState())

    /** Now, which the results' times are told against. */
    fun now(): Instant = clock.now()

    fun onQuery(text: String) {
        messages.onQuery(text)
        files.onQuery(text)
    }

    /** "Try again" on whichever search failed. */
    fun onRetry() {
        messages.retry()
        files.retry()
    }

    fun onLoadMoreMessages() = messages.loadMore()

    fun onLoadMoreFiles() = files.loadMore()

    /** The chat, shown next, goes to the message found, or to the one a file found came in. */
    fun onOpen(messageId: String) = messageJumps.ask(conversationId, messageId)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class ConversationSearchUiState(
    val chat: ChatAbout = ChatAbout(),
    val messages: PagedSearchState<Message> = PagedSearchState.NothingTyped,
    val files: PagedSearchState<ConversationFile> = PagedSearchState.NothingTyped,
) {
    val nothingTyped: Boolean get() = messages == PagedSearchState.NothingTyped

    /** Why either search failed, or null. */
    val failure: Exception? get() = ((messages as? PagedSearchState.Failed) ?: (files as? PagedSearchState.Failed))?.cause

    /** The messages and the files, once both are found. */
    internal val found: FoundInChat?
        get() {
            val messages = messages as? PagedSearchState.Found ?: return null
            val files = files as? PagedSearchState.Found ?: return null
            return FoundInChat(messages, files)
        }
}

/** What one text found in a chat. */
internal class FoundInChat(
    val messages: PagedSearchState.Found<Message>,
    val files: PagedSearchState.Found<ConversationFile>,
) {
    val query: String get() = messages.query
    val nothing: Boolean get() = messages.total == 0 && files.total == 0
}
