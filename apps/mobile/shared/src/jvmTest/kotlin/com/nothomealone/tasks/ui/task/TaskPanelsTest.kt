package com.nothomealone.tasks.ui.task

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.TaskActions
import com.nothomealone.tasks.ui.TaskPanelHost
import com.nothomealone.tasks.ui.form.TaskFormRequest
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** A task's panels in the dock (designs 9.2 and 9.4), on their view model over the fake repository. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TaskPanelsTest {
    private val options = hasContentDescription("More options")
    private var closed = 0

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** [task]'s panel open for [viewer], tall enough that nothing scrolls. */
    private fun test(
        task: Task,
        viewer: TaskViewer = TasksStates.parent,
        router: ItemActionRouter = fakeItemActionRouter(chatOn = false),
        block: ComposeUiTest.(FakeTasksRepository, TaskPanelsState) -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1600) {
        val repository = FakeTasksRepository(listOf(task))
        val state = TaskPanelsState(task.id)
        val viewModel = TaskViewModel(task.id, repository, FakeMembersRepository(TasksStates.members), flowOf(viewer))
        val actions = TaskActions(repository, MutableStateFlow(viewer), CoroutineScope(Dispatchers.Main))
        setContent {
            NhaTheme {
                TaskPanelHost { snackbar ->
                    if (state.opened == null || state.form != null) return@TaskPanelHost null
                    openedTaskPanel(
                        state = state,
                        viewModel = viewModel,
                        comments = { error("not opened here") },
                        actions = actions,
                        today = TasksStates.today,
                        zone = TasksStates.zone,
                        navigator = NoNavigation,
                        snackbar = snackbar,
                        onAllClosed = { closed++ },
                        itemActionRouter = router,
                    )
                }
            }
        }
        block(repository, state)
    }

    @Test
    fun theWideButtonMarksTheTaskDoneAndClosesIt() =
        test(TasksStates.bins) { repository, _ ->
            waitFor(hasText("Today, 18:00 · 5 points"))
            waitFor(hasText("1 of 3"))

            tap(hasTestTag("task-mark-done"))

            assertEquals(listOf<Call>(Call.MarkDone("bins")), repository.calls.filterIsInstance<Call.MarkDone>())
            assertEquals(1, closed)
        }

    @Test
    fun aParentApprovesOrSendsBackWithAReason() =
        test(TasksStates.room) { repository, _ ->
            waitFor(hasText("Waiting for your approval"))
            waitFor(hasText("Approving adds 10 points.", substring = true))

            tap(hasText("Send back"))
            tap(hasTestTag("task-send-back-confirm"))
            waitFor(hasText("Say why the task goes back."))
            onNode(hasTestTag("task-send-back-reason")).performTextInput("The clothes are on the chair")
            waitFor(hasText("28 of 200"))
            tap(hasTestTag("task-send-back-confirm"))

            assertEquals(
                listOf(Call.SendBack("room", "The clothes are on the chair")),
                repository.calls.filterIsInstance<Call.SendBack>(),
            )
            assertEquals(1, closed)
        }

    @Test
    fun aRepeatingTaskAsksWhetherOnlyThisOneIsDeleted() =
        test(TasksStates.bins) { repository, _ ->
            tap(options)
            tap(hasTestTag("task-delete"))
            tap(hasText("Delete only this one"))

            assertEquals(listOf(Call.Delete("bins", DeleteScope.This)), repository.calls.filterIsInstance<Call.Delete>())
            assertEquals(1, closed)
        }

    @Test
    fun editOpensTheFormOverTheTask() =
        test(TasksStates.bins) { _, state ->
            tap(options)
            tap(hasTestTag("task-edit"))

            assertEquals<TaskFormRequest?>(TaskFormRequest.Edit(TasksStates.bins), state.form)
            assertEquals("bins", state.opened)
            assertNull(state.over)
        }

    @Test
    fun aTaskIsSentToChatUnlessItIsPrivate() {
        val sendToChat = FakeSendToChat()
        test(TasksStates.bins, router = fakeItemActionRouter(sendToChat)) { _, _ ->
            tap(options)
            tap(hasText("Send to chat"))

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.TASKS, "bins"), "Take the bins out")), sendToChat.openedOn)
        }
        test(TasksStates.all.first { it.private }, router = fakeItemActionRouter(sendToChat)) { _, _ ->
            tap(options)
            waitFor(hasTestTag("task-share"))
            onNode(hasText("Send to chat")).assertDoesNotExist()
        }
    }

    @Test
    fun aTaskDeletedElsewhereSaysItIsGone() =
        test(TasksStates.bins) { repository, _ ->
            val notFound = ApiProblemException(ApiProblem(type = "/problems/not-found", title = "Not found", status = 404), Headers.Empty)
            repository.taskStates.value = mapOf("bins" to LoadState.Content(TasksStates.bins, FakeTasksRepository.LOADED_AT, notFound))

            waitFor(hasText("Task not found"))
            tap(hasText("Close"))

            assertEquals(1, closed)
        }
}
