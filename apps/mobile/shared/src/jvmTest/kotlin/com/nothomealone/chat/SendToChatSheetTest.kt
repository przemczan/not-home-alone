package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ui.sendtochat.SendToChatAction
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.http.Headers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Chat's "Send to chat" sheet (docs/chat/spec.md › Send to chat), opened on Anna's note through its
 * [SendToChatAction]: what it posts and what the item's screen is told, and how it looks in light and
 * dark on a 360 × 780 dp phone, as `screenshots/screens/send-to-chat-<scene>-<light|dark>.png`. It has no
 * design of its own: design 9.4 and 10.6 name it in the items' menus, and it shows design 7.8's rows.
 */
@OptIn(ExperimentalTestApi::class)
class SendToChatSheetTest {
    private val item = ActionItem(StoredLink(ModuleKeys.NOTES, "n1"), "Pool bag checklist")

    private class Opened(
        val repository: FakeChatRepository = FakeChatRepository(),
        val chatAccess: MutableStateFlow<ModuleAccess?> = MutableStateFlow(ModuleAccess.Open(ModulePermission.Edit)),
        val snackbars: MutableList<String> = mutableListOf(),
        var closed: Boolean = false,
    )

    private fun ComposeUiTest.open(
        opened: Opened,
        mode: ThemeMode = ThemeMode.Light,
    ) {
        val action = SendToChatAction(opened.repository, opened.chatAccess, MutableStateFlow(true))
        val host =
            ItemActionSheetHost(
                item = item,
                navigator = NoNavigation,
                showSnackbar = { message, actionLabel, _ -> opened.snackbars += "$message · $actionLabel" },
                onClose = { opened.closed = true },
            )
        setContent {
            NhaTheme(mode) {
                CompositionLocalProvider(LocalLinkedModules provides MessageLinksFixture.linkedModules) {
                    action.Sheet(host)
                }
            }
        }
        waitFor(hasText("Pool bag checklist"))
        waitForIdle()
    }

    private fun ComposeUiTest.send() {
        onNode(hasText("Send") and hasRole(Role.Button)).performClick()
        waitForIdle()
    }

    @Test
    fun sendPostsTheLinkToGeneralThenClosesAndTheItemsScreenSaysWhere() =
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            val opened = Opened()
            open(opened)

            send()

            assertEquals(listOf("postMessage ${ChatStates.GENERAL}  link=notes/n1"), opened.repository.calls)
            assertEquals(listOf("Sent to General · Open chat"), opened.snackbars)
            assertTrue(opened.closed)
        }

    @Test
    fun aRefusalStaysInTheSheet() =
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            val opened = Opened()
            opened.repository.failure = linkNotAvailable()
            open(opened)

            send()

            waitFor(hasText("This can't be sent: it is no longer available to link to."))
            assertEquals(emptyList(), opened.snackbars)
            assertEquals(false, opened.closed)
        }

    /** What happens once the sheet is open, before it is captured. */
    private val scenes: Map<String, ComposeUiTest.(Opened) -> Unit> =
        mapOf(
            "send-to-chat" to {},
            "send-to-chat-refused" to { opened ->
                opened.repository.failure = linkNotAvailable()
                send()
                waitFor(hasText("This can't be sent: it is no longer available to link to."))
            },
            "send-to-chat-switched-off" to { opened ->
                opened.chatAccess.value = ModuleAccess.SwitchedOff
                waitFor(hasText("Chat was switched off, so this can't be sent."))
            },
        )

    @Test
    fun everySceneLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, act) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        val opened = Opened()
                        open(opened, mode)
                        act(opened)
                        waitForIdle()
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun linkNotAvailable() =
        ApiProblemException(
            ApiProblem(type = "/problems/validation-failed", title = "Invalid", status = 422, reasons = listOf("link-not-available")),
            Headers.Empty,
        )

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
