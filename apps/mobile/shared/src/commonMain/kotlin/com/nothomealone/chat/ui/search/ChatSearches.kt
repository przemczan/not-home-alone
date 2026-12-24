package com.nothomealone.chat.ui.search

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.ConversationFile
import com.nothomealone.chat.data.ConversationFileGroup
import com.nothomealone.chat.data.Message
import kotlinx.coroutines.CoroutineScope

/** Finds messages by their text: in the chat [conversationId], or in every one the member sees when it is null. */
fun messageSearch(
    repository: ChatRepository,
    scope: CoroutineScope,
    conversationId: String? = null,
): PagedSearch<Message> =
    PagedSearch(scope, keyOf = Message::id) { query, cursor ->
        val page = repository.searchMessages(query, conversationId, cursor)
        FoundPage(page.messages, page.total, page.nextCursor)
    }

/** Finds the files of a chat by their name, of one [group] when given; with [listsAll] every one until a name is typed. */
fun fileSearch(
    repository: ChatRepository,
    scope: CoroutineScope,
    conversationId: String,
    group: ConversationFileGroup? = null,
    listsAll: Boolean = false,
): PagedSearch<ConversationFile> =
    PagedSearch(scope, keyOf = { it.file.id }, listsAll = listsAll) { query, cursor ->
        val page = repository.files(conversationId, group, query.ifEmpty { null }, cursor)
        FoundPage(page.files, page.total, page.nextCursor)
    }
