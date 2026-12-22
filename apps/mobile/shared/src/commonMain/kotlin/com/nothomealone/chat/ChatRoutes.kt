package com.nothomealone.chat

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.chat.ui.ConversationScreen
import com.nothomealone.chat.ui.ConversationsScreen
import com.nothomealone.chat.ui.share.SendToScreen
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import kotlinx.serialization.Serializable

/** Design 7.1, the Chat tab's root. */
@Serializable
data object ConversationsRoute

/** Design 7.2: one conversation; its sheets (actions, pins, reactions, mentions) are not routes. */
@Serializable
data class ConversationRoute(
    val conversationId: String,
)

/** Design 7.8: Send to, pushed over the current tab while a share from another app waits in the ShareInbox. */
@Serializable
data object SendToRoute

/** Adds chat's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.chatGraph(navigator: ShellNavigator) {
    composable<ConversationsRoute> { UnmovedMainScreen { ConversationsScreen(navigator = navigator) } }
    composable<ConversationRoute> { entry ->
        ConversationScreen(conversationId = entry.toRoute<ConversationRoute>().conversationId, navigator = navigator)
    }
    composable<SendToRoute> { SendToScreen(navigator = navigator) }
}
