package com.nothomealone.chat

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.chat.ui.ConversationScreen
import com.nothomealone.chat.ui.ConversationsScreen
import com.nothomealone.chat.ui.files.ConversationFilesScreen
import com.nothomealone.chat.ui.members.ConversationMembersScreen
import com.nothomealone.chat.ui.pins.ConversationPinsScreen
import com.nothomealone.chat.ui.search.ConversationSearchScreen
import com.nothomealone.chat.ui.search.MessageSearchScreen
import com.nothomealone.chat.ui.share.SendToScreen
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable

/** The chats, the Chat tab's root. */
@Serializable
data object ConversationsRoute

/** One conversation; its panels (options, attaching, a message's actions) are not routes. */
@Serializable
data class ConversationRoute(
    val conversationId: String,
)

/** Search messages in every chat, pushed from the chats with the [query] typed there. */
@Serializable
data class MessageSearchRoute(
    val query: String,
)

/** The search of one chat, pushed from its options. */
@Serializable
data class ConversationSearchRoute(
    val conversationId: String,
)

/** The files sent in one chat, pushed from its options. */
@Serializable
data class ConversationFilesRoute(
    val conversationId: String,
)

/** The pinned messages of one chat, pushed from its options and its pinned line. */
@Serializable
data class ConversationPinsRoute(
    val conversationId: String,
)

/** Who is in one chat, pushed from its options. */
@Serializable
data class ConversationMembersRoute(
    val conversationId: String,
)

/** Send to a chat, pushed over the current tab while a share from another app waits in the ShareInbox. */
@Serializable
data object SendToRoute

/** Adds chat's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.chatGraph(navigator: ShellNavigator) {
    composable<ConversationsRoute> { ConversationsScreen(navigator = navigator) }
    composable<ConversationRoute> { entry ->
        ConversationScreen(conversationId = entry.toRoute<ConversationRoute>().conversationId, navigator = navigator)
    }
    composable<MessageSearchRoute> { entry ->
        MessageSearchScreen(query = entry.toRoute<MessageSearchRoute>().query, navigator = navigator)
    }
    composable<ConversationSearchRoute> { entry ->
        ConversationSearchScreen(entry.toRoute<ConversationSearchRoute>().conversationId, navigator)
    }
    composable<ConversationFilesRoute> { entry ->
        ConversationFilesScreen(entry.toRoute<ConversationFilesRoute>().conversationId, navigator)
    }
    composable<ConversationPinsRoute> { entry ->
        ConversationPinsScreen(entry.toRoute<ConversationPinsRoute>().conversationId, navigator)
    }
    composable<ConversationMembersRoute> { entry ->
        ConversationMembersScreen(entry.toRoute<ConversationMembersRoute>().conversationId, navigator)
    }
    composable<SendToRoute> { SendToScreen(navigator = navigator) }
}
