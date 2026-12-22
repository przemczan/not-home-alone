package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.today.NewConversationForm
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Instant

/** "Message" behind Today's plus, on its view model over a fake repository. */
@OptIn(ExperimentalTestApi::class)
class MessageTodayAddingTest {
    private val events = mutableListOf<String>()

    private val navigator =
        object : ShellNavigator {
            override fun push(route: Any) {
                events += "push $route"
            }

            override fun back() = Unit

            override fun openModule(moduleKey: String) = Unit

            override fun openNotifications() = Unit

            override fun openLink(path: String) = Unit
        }

    private val clock =
        object : Clock {
            override fun now(): Instant = ChatStates.NOW
        }

    @Test
    fun theFormGivesWayToTheConversationPicked() =
        runComposeUiTest {
            val model = ConversationsViewModel(FakeChatRepository(), clock, flowOf(true))
            val snackbar = SnackbarHostState()
            var open by mutableStateOf(true)
            val onClosed: () -> Unit = {
                open = false
                events += "closed"
            }
            setContent { NhaTheme { if (open) NewConversationForm(navigator, snackbar, onClosed, model) } }

            val directMessage = hasText("Direct message") and hasRole(Role.Button)
            waitFor(directMessage)
            onNode(directMessage).performClick()
            waitFor(hasText("Direct message") and isHeading())
            val ola = hasText("Ola") and hasRole(Role.Button)
            waitFor(ola)
            onNode(ola).performClick()
            waitUntil(timeoutMillis = 5_000) { events.size == 2 }

            assertEquals(listOf("closed", "push ${ConversationRoute(ChatStates.DM_OLA)}"), events)
        }
}
