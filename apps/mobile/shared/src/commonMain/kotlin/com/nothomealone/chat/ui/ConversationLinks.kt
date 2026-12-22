package com.nothomealone.chat.ui

import com.nothomealone.chat.ConversationFilesRoute
import com.nothomealone.chat.ConversationMembersRoute
import com.nothomealone.chat.ConversationPinsRoute
import com.nothomealone.chat.ConversationRoute
import com.nothomealone.chat.ConversationSearchRoute
import com.nothomealone.chat.data.Conversation
import com.nothomealone.shell.ShellNavigator

/** The screens a chat's options lead to; one that is null isn't offered. */
internal class ConversationLinks(
    val onSearch: ((Conversation) -> Unit)? = null,
    val onOpenPins: ((Conversation) -> Unit)? = null,
    val onOpenFiles: ((Conversation) -> Unit)? = null,
    val onOpenMembers: ((Conversation) -> Unit)? = null,
)

/** Pushes each of the chat's screens; its members' own, which is already open, offers no [members]. */
internal fun conversationLinksTo(
    navigator: ShellNavigator,
    members: Boolean = true,
) = ConversationLinks(
    onSearch = { navigator.push(ConversationSearchRoute(it.id)) },
    onOpenPins = { navigator.push(ConversationPinsRoute(it.id)) },
    onOpenFiles = { navigator.push(ConversationFilesRoute(it.id)) },
    onOpenMembers = { conversation: Conversation -> navigator.push(ConversationMembersRoute(conversation.id)) }.takeIf { members },
)

/** Back to the chat from a screen inside it, or on to it when the screen was opened from the chats, with no chat beneath. */
internal fun ShellNavigator.showChat(conversationId: String) {
    val chat = ConversationRoute(conversationId)
    if (!backTo(chat)) push(chat)
}

/** Out of a chat the member left or deleted from a screen inside it, never landing on the chat itself. */
internal fun ShellNavigator.leaveChat(conversationId: String) {
    backTo(ConversationRoute(conversationId))
    back()
}
