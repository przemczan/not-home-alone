package com.nothomealone.chat

import androidx.compose.runtime.remember
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.toRoute
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.PARENTS
import com.nothomealone.chat.ui.leaveChat
import com.nothomealone.chat.ui.showChat
import com.nothomealone.shell.ShellNavigation
import kotlin.test.Test
import kotlin.test.assertEquals

/** Going from a screen inside a chat to the chat, on the shell's real back stack. */
@OptIn(ExperimentalTestApi::class)
class ChatNavigationTest {
    private lateinit var navigator: ShellNavigation

    private fun ComposeUiTest.openTheChats() {
        setContent {
            val controller = rememberNavController()
            navigator = remember { ShellNavigation(controller, modules = emptyList(), openOnWeb = {}) }
            NavHost(controller, startDestination = ConversationsRoute) {
                composable<ConversationsRoute> {}
                composable<ConversationRoute> {}
                composable<ConversationMembersRoute> {}
                composable<ConversationSearchRoute> {}
            }
        }
        waitForIdle()
    }

    private fun stack(): List<String> =
        navigator.navController.currentBackStack.value
            .mapNotNull {
                it.destination.route
                    ?.substringAfterLast('.')
                    ?.substringBefore('/')
            }

    private fun shownChat(): String? =
        navigator.navController.currentBackStackEntry
            ?.toRoute<ConversationRoute>()
            ?.conversationId

    @Test
    fun aResultGoesBackToItsChatHoweverManyScreensAreOverIt() =
        runComposeUiTest {
            openTheChats()
            runOnUiThread {
                listOf(
                    ConversationRoute(PARENTS),
                    ConversationRoute(GENERAL),
                    ConversationMembersRoute(GENERAL),
                    ConversationSearchRoute(GENERAL),
                ).forEach(navigator::push)
                navigator.showChat(GENERAL)
            }

            assertEquals(GENERAL, shownChat())
            assertEquals(listOf("ConversationsRoute", "ConversationRoute", "ConversationRoute"), stack())
        }

    @Test
    fun aResultOpensItsChatWhenOnlyTheChatsOrAnotherChatAreBeneath() =
        runComposeUiTest {
            openTheChats()
            runOnUiThread {
                listOf(ConversationRoute(PARENTS), ConversationSearchRoute(GENERAL)).forEach(navigator::push)
                navigator.showChat(GENERAL)
            }

            assertEquals(GENERAL, shownChat())
            assertEquals(listOf("ConversationsRoute", "ConversationRoute", "ConversationSearchRoute", "ConversationRoute"), stack())
        }

    @Test
    fun aChatOpensFromAnotherOneButOnlyOnceWhenTappedTwice() =
        runComposeUiTest {
            openTheChats()
            runOnUiThread {
                listOf(ConversationRoute(GENERAL), ConversationRoute(PARENTS), ConversationRoute(PARENTS)).forEach(navigator::push)
            }

            assertEquals(PARENTS, shownChat())
            assertEquals(listOf("ConversationsRoute", "ConversationRoute", "ConversationRoute"), stack())
        }

    @Test
    fun aChatLeftFromItsMembersIsNotShownAgain() =
        runComposeUiTest {
            openTheChats()
            runOnUiThread {
                listOf(ConversationRoute(GENERAL), ConversationMembersRoute(GENERAL)).forEach(navigator::push)
                navigator.leaveChat(GENERAL)
            }

            assertEquals(listOf("ConversationsRoute"), stack())
        }
}
