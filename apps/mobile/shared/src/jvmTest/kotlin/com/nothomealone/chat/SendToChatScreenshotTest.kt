package com.nothomealone.chat

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.ui.sendtochat.SendToChatAction
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LinkedModule
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.tasks_name
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.shoppinglist.ShoppingStates
import com.nothomealone.shoppinglist.ui.ShoppingListActions
import com.nothomealone.shoppinglist.ui.ShoppingListContent
import com.nothomealone.shoppinglist.ui.rememberListItemActions
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.ui.TasksContent
import com.nothomealone.tasks.ui.TasksScreenActions
import com.nothomealone.tasks.ui.sheet.TaskSheetActions
import com.nothomealone.tasks.ui.sheet.TaskSheetContent
import com.nothomealone.tasks.ui.sheet.TaskUiState
import com.nothomealone.tasks.ui.sheet.rememberTaskItemActions
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.http.Headers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * "Send to chat" over a list, whose screen has the new design, and over a task's sheet, whose hasn't, in light and
 * dark on a 360 × 780 dp phone, as `screenshots/screens/send-to-chat-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class SendToChatScreenshotTest {
    private class Scene(
        val act: ComposeUiTest.() -> Unit,
        val content: @Composable (SendToChatAction) -> Unit,
        val failure: Exception? = null,
    )

    private val linkedModules =
        MessageLinksFixture.linkedModules + (ModuleKeys.TASKS to LinkedModule(Res.string.tasks_name, Res.drawable.ic_list_checks))

    private val refusal =
        ApiProblemException(
            ApiProblem(type = "/problems/validation-failed", title = "Invalid", status = 422, reasons = listOf("link-not-available")),
            Headers.Empty,
        )

    private fun ComposeUiTest.openSendToChat(options: SemanticsMatcher) {
        onNode(options).performClick()
        waitFor(hasText("Send to chat"))
        onNode(hasText("Send to chat")).performClick()
        waitFor(hasText("Shows as a card in the chat"))
    }

    private val listOptions = hasContentDescription("More options") and hasRole(Role.Button)

    private val scenes =
        mapOf(
            "list" to Scene(act = { openSendToChat(listOptions) }, content = { ListScreen(it) }),
            "list-refused" to
                Scene(
                    act = {
                        openSendToChat(listOptions)
                        onNode(hasText("Send") and hasRole(Role.Button)).performClick()
                        waitFor(hasText("This can't be sent: it is no longer available to link to."))
                    },
                    content = { ListScreen(it) },
                    failure = refusal,
                ),
            "task" to Scene(act = { openSendToChat(hasTestTag("task-more")) }, content = { TaskScreen(it) }),
        )

    @Composable
    private fun ListScreen(action: SendToChatAction) {
        val state = remember { ShoppingStates.listState() }
        val snackbar = rememberSnackbarHostState()
        val router = remember { fakeItemActionRouter(action) }
        ShoppingListContent(
            uiState = state,
            actions = ShoppingListActions(),
            snackbar = snackbar,
            itemActions = state.data?.let { rememberListItemActions(it.shown.list, NoNavigation, snackbar, router) },
        )
    }

    @Composable
    private fun TaskScreen(action: SendToChatAction) {
        val snackbar = rememberSnackbarHostState()
        val router = remember { fakeItemActionRouter(action) }
        TasksContent(uiState = TasksStates.state(), snackbar = snackbar, actions = TasksScreenActions())
        TaskSheetContent(
            state = rememberBottomSheetState(BottomSheetValue.Expanded),
            uiState =
                TaskUiState(
                    task = LoadState.Content(TasksStates.bins, FakeTasksRepository.LOADED_AT),
                    members = TasksStates.members.associateBy { it.id },
                    viewer = TasksStates.parent,
                ),
            actions = TaskSheetActions(),
            itemActions = rememberTaskItemActions(TasksStates.bins, NoNavigation, snackbar, router),
        )
    }

    @Test
    fun everySceneLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/send-to-chat-$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        path: String,
    ) = runDesktopComposeUiTest(width = 360, height = 780) {
        val repository = FakeChatRepository().apply { failure = scene.failure }
        val access = MutableStateFlow<ModuleAccess?>(ModuleAccess.Open(ModulePermission.Edit))
        val action = SendToChatAction(repository, access, MutableStateFlow(true), LastUsedChat())
        setContent {
            // The task's screen draws its top bar inside the shell only.
            CalendarStates.Host(mode) {
                CompositionLocalProvider(LocalLinkedModules provides linkedModules) { scene.content(action) }
            }
        }
        waitForIdle()
        scene.act(this)
        waitForIdle()
        onAllNodes(isRoot()).onLast().captureRoboImage(path)
    }
}
