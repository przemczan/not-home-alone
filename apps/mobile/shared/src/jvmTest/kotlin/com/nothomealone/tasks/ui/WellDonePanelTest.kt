package com.nothomealone.tasks.ui

import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlin.test.Test
import kotlin.test.assertEquals

/** What a Child sees once they ticked a task with points: the Done! panel (design 9.7) in the screen's dock. */
@OptIn(ExperimentalTestApi::class)
class WellDonePanelTest {
    private val piano: Task = TasksStates.olas.first { it.id == "piano" }
    private val points = LoadState.Content(listOf(PointsTotal(OTHER, "Ola", 65)), FakeTasksRepository.LOADED_AT)
    private lateinit var actions: TaskActions

    /** Ola's screen on which she just ticked the piano. */
    private fun ComposeUiTest.tickPiano(repository: FakeTasksRepository) {
        setContent {
            CalendarStates.Host {
                val scope = rememberCoroutineScope()
                actions = remember { TaskActions(repository, MutableStateFlow(TasksStates.ola), scope) }
                val state = remember { WellDoneState() }
                TaskPanelHost { snackbar ->
                    TaskNotices(actions, snackbar, state, TasksStates.members.associateBy { it.id })
                    wellDonePanel(state, actions, TasksStates.members.associateBy { it.id }) { flowOf(points) }
                }
            }
        }
        waitForIdle()
        actions.markDone(piano)
        waitFor(hasText("Well done, Ola!"))
    }

    private fun repository(waits: Boolean) = FakeTasksRepository(listOf(piano), memberId = OTHER).apply { waitsForApproval = waits }

    @Test
    fun aTaskThatWaitsForAParentSaysThePointsNowAndOnceApproved() =
        runDesktopComposeUiTest(width = 360, height = 900) {
            tickPiano(repository(waits = true))

            onNode(hasText("A Parent takes a look", substring = true)).assertExists()
            onNode(hasText("65 points now")).assertExists()
            onNode(hasText("${65 + piano.points} once it's approved")).assertExists()

            tap(hasTestTag("task-well-done-close"))
            waitUntil(timeoutMillis = 5_000) { actions.justDone.value.isEmpty() }
        }

    @Test
    fun itIsntDoneYetOpensTheTaskAgain() =
        runDesktopComposeUiTest(width = 360, height = 900) {
            val repository = repository(waits = true)
            tickPiano(repository)

            tap(hasText("It isn't done yet"))

            waitUntil(timeoutMillis = 5_000) { repository.calls.size == 2 }
            assertEquals(FakeTasksRepository.Call.UndoDone("piano"), repository.calls.last())
        }

    @Test
    fun aTaskDoneAtOnceSaysItsPointsAreIn() =
        runDesktopComposeUiTest(width = 360, height = 900) {
            tickPiano(repository(waits = false))

            onNode(hasText("You finished “Practise the piano” and got", substring = true)).assertExists()
            onNode(hasText("65 points now")).assertDoesNotExist()
        }
}
