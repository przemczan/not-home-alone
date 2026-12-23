package com.nothomealone.tasks.ui.today

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.ME
import com.nothomealone.tasks.TASK_CREATED_AT
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import com.nothomealone.tasks.ui.form.newTaskDraft
import com.nothomealone.tasks.ui.form.newTaskOf
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.ui.components.AboveDock
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.time.Duration.Companion.minutes

/** Tasks on Today: its rows, ticking one with Undo, and a typed line made a task for the member. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksTodayTest {
    private var section: TodaySectionContent? = null

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun viewModel(repository: FakeTasksRepository) =
        TasksTodayViewModel(
            repository,
            FakeMembersRepository(TasksStates.members),
            flowOf(taskViewer()),
            flowOf(TasksStates.zone),
            TasksStates.clock,
        )

    private fun ComposeUiTest.showSection(repository: FakeTasksRepository) {
        val viewModel = viewModel(repository)
        setContent {
            CalendarStates.Host {
                val snackbar = rememberSnackbarHostState()
                val content = tasksTodayContent(viewModel, NoNavigation, snackbar)
                section = content
                Column {
                    content.rows?.invoke()
                    AboveDock(snackbar = snackbar, nextStep = null, hasNextStep = false, onNextStepHeight = {})
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun itShowsFiveTasksAndTicksOneWithUndo() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val tasks =
                (1..6).map {
                    task(
                        id = "t$it",
                        title = "Task $it",
                        assigneeId = if (it == 1) null else ME,
                        createdAt = TASK_CREATED_AT + it.minutes,
                    )
                }
            val repository = FakeTasksRepository(tasks)
            showSection(repository)

            waitFor(hasText("To do"))
            onNode(hasText("All 6")).assertExists()
            onNode(hasText("Anyone can do it")).assertExists()
            onNode(hasTestTag(taskRowTag("t5"))).assertExists()
            onNode(hasTestTag(taskRowTag("t6"))).assertDoesNotExist()

            onNode(hasTestTag("task-tick-t1")).performClick()
            waitFor(hasText("“Task 1” is done"))
            onNode(hasTestTag(taskRowTag("t1"))).assertExists()
            onNode(hasText("Undo") and hasRole(Role.Button)).performClick()

            waitUntil(timeoutMillis = 5_000) {
                repository.calls == listOf(FakeTasksRepository.Call.MarkDone("t1"), FakeTasksRepository.Call.UndoDone("t1"))
            }
        }

    @Test
    fun aFailedLoadWithNothingCachedHasNoRows() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository()
            repository.viewStates.value = mapOf(TaskView.All to LoadState.Error(IllegalStateException("No connection")))
            showSection(repository)

            waitUntil(timeoutMillis = 5_000) { section?.state == TodaySectionState.Failed }
            assertNull(section?.rows)
        }

    @Test
    fun aTypedLineBecomesATaskForTheMember() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository()
            val viewModel = viewModel(repository)
            var typed: TodayTypedAdding? = null
            setContent { CalendarStates.Host { typed = typedTask(viewModel) } }
            waitUntil(timeoutMillis = 5_000) { typed != null }
            val adding = checkNotNull(typed)

            assertEquals("Candles added to your tasks", runBlocking { adding.add("Candles") })
            val expected = newTaskOf(newTaskDraft().copy(title = "Candles", assigneeId = ME))
            assertEquals(listOf<FakeTasksRepository.Call>(FakeTasksRepository.Call.Create(expected)), repository.calls)

            repository.failure = IllegalStateException("No connection")
            assertFailsWith<IllegalStateException> { runBlocking { adding.add("Milk") } }
        }
}
