package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.chat.ChatStates.DM_TOMEK
import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.ui.sendtochat.SendToChatAction
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.flow.MutableStateFlow
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** Chat's "Send to chat" panel, opened on Anna's note through its [SendToChatAction] with Tomek's chat used last. */
@OptIn(ExperimentalTestApi::class)
class SendToChatTest {
    private val repository = FakeChatRepository()
    private val chatAccess = MutableStateFlow<ModuleAccess?>(ModuleAccess.Open(ModulePermission.Edit))
    private val online = MutableStateFlow(true)
    private val lastUsedChat = LastUsedChat().apply { onUsed(DM_TOMEK) }
    private val back = SystemBack()
    private val navigator = FakeShellNavigator()
    private val snackbars = mutableListOf<String>()
    private var closed = false
    private val send = hasText("Send") and hasRole(Role.Button)

    private fun ComposeUiTest.open() {
        val host =
            ItemActionSheetHost(
                item = ActionItem(StoredLink(ModuleKeys.NOTES, "n1"), "Pool bag checklist"),
                navigator = navigator,
                showSnackbar = { message, actionLabel, onAction ->
                    snackbars += "$message · $actionLabel"
                    onAction()
                },
                onClose = { closed = true },
            )
        setContent {
            back.Provide {
                NhaTheme {
                    CompositionLocalProvider(LocalLinkedModules provides MessageLinksFixture.linkedModules) {
                        SendToChatAction(repository, chatAccess, online, lastUsedChat).Sheet(host)
                    }
                }
            }
        }
        waitFor(hasText("Pool bag checklist") and hasText("Shows as a card in the chat"))
        waitForIdle()
    }

    private fun ComposeUiTest.tap(text: String) {
        onNode(hasText(text) and hasRole(Role.Button)).performClick()
        waitForIdle()
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    @Test
    fun theChatUsedLastIsPickedAndSendSaysWhereItWentAndOpensIt() =
        runComposeUiTest {
            open()
            onNode(hasText("Tomek")).assertIsSelected()

            onNode(hasSetTextAction()).performTextInput("For Saturday")
            tap("Send")

            assertEquals(listOf("postMessage $DM_TOMEK For Saturday link=notes/n1"), repository.calls)
            assertEquals(listOf("Sent to Tomek · Open chat"), snackbars)
            assertEquals(listOf("module ${ModuleKeys.CHAT}", "push ${ConversationRoute(DM_TOMEK)}"), navigator.went)
            assertTrue(closed)
        }

    @Test
    fun aRefusalStaysInThePanelUntilAnotherChatIsPicked() =
        runComposeUiTest {
            repository.failure =
                ApiProblemException(ApiProblem(type = "/problems/conversation-closed", title = "Closed", status = 409), Headers.Empty)
            open()

            tap("Send")

            val refusal = hasText("This conversation takes no new messages now. Pick another.")
            waitFor(refusal)
            assertFalse(closed)
            repository.failure = null
            tap("General")
            onNode(refusal).assertDoesNotExist()
            tap("Send")
            assertEquals("postMessage $GENERAL  link=notes/n1", repository.calls.last())
        }

    @Test
    fun whatKeepsItFromBeingSentIsSaid() =
        runComposeUiTest {
            repository.conversationsState.value = LoadState.Error(IOException())
            open()
            onNode(hasText("Try again") and hasRole(Role.Button)).assertExists()

            repository.conversationsState.value = LoadState.Content(emptyList(), LOADED_AT)
            waitFor(hasText("There's no conversation you can post in."))
            onNode(send).assertIsNotEnabled()

            online.value = false
            waitFor(hasText("Needs a connection") and hasRole(Role.Button))

            chatAccess.value = ModuleAccess.SwitchedOff
            waitFor(hasText("Chat was switched off, so this can't be sent."))
            onNode(hasSetTextAction()).assertDoesNotExist()
        }

    @Test
    fun backClosesItAndAsksFirstOnceAMessageIsTyped() =
        runComposeUiTest {
            open()
            onNode(hasSetTextAction()).performTextInput("For Saturday")

            // The keyboard, then the question.
            pressBack()
            pressBack()
            assertFalse(closed)
            tap("Discard the changes")

            assertTrue(closed)
            assertEquals(emptyList(), repository.calls)
        }
}
