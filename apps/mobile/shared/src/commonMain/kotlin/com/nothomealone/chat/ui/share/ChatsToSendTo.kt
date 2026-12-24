package com.nothomealone.chat.ui.share

import com.nothomealone.chat.data.ChatRepository
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.data.orderConversations
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map

/** The chats something can be sent to, as "Send to chat" and what another app shares list them. */
data class ChatsToSendTo(
    /** Those the member may post in: the one used last, then General and the rest by their latest message. */
    val conversations: LoadState<List<Conversation>> = LoadState.Loading,
    /** Every member of the family, removed ones too; empty until loaded. */
    val members: List<Member> = emptyList(),
    val viewerId: String? = null,
) {
    val loaded: List<Conversation>? get() = (conversations as? LoadState.Content)?.data

    /** The one [picked], or the first until the member picks; null once the one picked can't be sent to any more. */
    fun chosen(picked: String?): Conversation? = if (picked == null) loaded?.firstOrNull() else loaded?.firstOrNull { it.id == picked }
}

/**
 * Lists the [ChatsToSendTo] for one thing to send. The first is the chat used last, or the one with the latest message
 * when none was used since the app started. It is settled once, so a message that comes meanwhile doesn't change where
 * the thing goes.
 */
internal class ChatsToSendToSource(
    repository: ChatRepository,
    lastUsedChat: LastUsedChat,
) {
    private var firstId: String? = lastUsedChat.conversationId

    val chats: Flow<ChatsToSendTo> =
        combine(
            repository.conversations,
            // The rows still show while the members fail to load, naming nobody.
            repository.members.map { (it as? LoadState.Content)?.data.orEmpty() },
            repository.viewerId,
        ) { conversations, members, viewerId -> ChatsToSendTo(listed(conversations), members, viewerId) }

    private fun listed(conversations: LoadState<List<Conversation>>): LoadState<List<Conversation>> {
        if (conversations !is LoadState.Content) return conversations
        val open = orderConversations(conversations.data.filter { it.can.post && !it.closed })
        val first = open.firstOrNull { it.id == firstId } ?: open.maxByOrNull { it.lastMessageAt ?: it.createdAt }
        firstId = first?.id
        return conversations.copy(data = listOfNotNull(first) + (open - setOfNotNull(first)))
    }
}
