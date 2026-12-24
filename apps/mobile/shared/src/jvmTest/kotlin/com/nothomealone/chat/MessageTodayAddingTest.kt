package com.nothomealone.chat

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.chat.ui.ConversationsViewModel
import com.nothomealone.chat.ui.today.newConversationPanel
import com.nothomealone.di.AppScope
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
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

    private val snackbar = SnackbarHostState()

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    /** The form in a dock, as Today shows it until it closed. */
    private fun ComposeUiTest.openTheForm() {
        val model =
            ConversationsViewModel(
                repository = FakeChatRepository(),
                clock = clock,
                appScope = AppScope(Dispatchers.Main),
                offlineState = OfflineState(JvmNetworkMonitor(), clock),
                mayStart = flowOf(true),
            )
        var open by mutableStateOf(true)
        val onClosed: () -> Unit = {
            open = false
            events += "closed"
        }
        setContent {
            NhaTheme {
                val panel = if (open) newConversationPanel(navigator, snackbar, onClosed, model) else null
                Dock(state = remember { DockState() }, panel = panel, row = {})
            }
        }
    }

    @Test
    fun theFormGivesWayToTheConversationPicked() =
        runComposeUiTest {
            openTheForm()

            waitFor(button("Ola"))
            onNode(button("Ola")).performClick()
            waitUntil(timeoutMillis = 5_000) { events.size == 2 }

            assertEquals(listOf("closed", "push ${ConversationRoute(ChatStates.DM_OLA)}"), events)
        }

    @Test
    fun theRoomMadeOpensThoughItsFormClosedBefore() =
        runComposeUiTest {
            openTheForm()

            waitFor(button("Make a room"))
            onNode(button("Make a room")).performClick()
            waitFor(hasSetTextAction())
            onNode(hasSetTextAction()).performTextInput("Books")
            onNode(hasText("Everyone")).performClick()
            onNode(button("Make the room")).performClick()
            waitUntil(timeoutMillis = 5_000) { events.size == 2 }

            assertEquals(listOf("closed", "push ${ConversationRoute("c-made-1")}"), events)
        }
}
