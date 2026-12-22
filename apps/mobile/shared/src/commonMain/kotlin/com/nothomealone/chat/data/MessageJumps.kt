package com.nothomealone.chat.data

import com.nothomealone.auth.SignOutCleaner
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update

/**
 * The messages other screens ask a conversation to show, such as a search result, a file or a pin: the
 * screen asks here, then goes back to the conversation or opens it, which takes the request and brings
 * the message into view. A conversation holds one request, the latest.
 */
class MessageJumps : SignOutCleaner {
    private val requests = MutableStateFlow<Map<String, String>>(emptyMap())

    fun ask(
        conversationId: String,
        messageId: String,
    ) = requests.update { it + (conversationId to messageId) }

    /** The message asked for in [conversationId], null while there is none. */
    fun requestedIn(conversationId: String): Flow<String?> = requests.map { it[conversationId] }.distinctUntilChanged()

    /** The conversation took the request for [messageId]; one asked for meanwhile stays. */
    fun taken(
        conversationId: String,
        messageId: String,
    ) = requests.update { if (it[conversationId] == messageId) it - conversationId else it }

    override suspend fun clear() {
        requests.value = emptyMap()
    }
}
