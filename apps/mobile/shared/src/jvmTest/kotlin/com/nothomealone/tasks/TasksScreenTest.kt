package com.nothomealone.tasks

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ModulePermission
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.data.NextTaskOutcome
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.ui.tap
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The Tasks screen: its list and filters, ticking with Undo, and its dock's field. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksScreenTest {
    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private val undo = hasText("Undo") and hasRole(Role.Button)
    private val field = hasSetTextAction()
    private val options = hasContentDescription("More options")
    private val filterChip = hasTestTag("tasks-filter")

    /** Anna as a Child who may edit, so a task she types is hers. */
    private val editor = taskViewer(permission = ModulePermission.Edit)

    private fun row(id: String) = hasTestTag(taskRowTag(id))

    private fun ComposeUiTest.pick(filter: String) {
        tap(options)
        tap(hasText(filter) and hasRole(Role.Button))
    }

    private fun ComposeUiTest.waitForCalls(
        repository: FakeTasksRepository,
        vararg calls: Call,
    ) = waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }

    @Test
    fun theOptionsPickAFilterAndItsChipTakesItOff() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.all)))
            onNode(row("boiler")).assertExists()
            onNode(row("stairs")).assertDoesNotExist()

            pick("Everyone")

            waitFor(row("stairs"))
            waitFor(hasText("7 open · 3 due today"))
            // By when each is due, after what waits for the Parent.
            val headings = listOf("Waiting for your approval", "Overdue", "Today", "This week", "Later", "No due date")
            val tops = headings.map { onNode(hasText(it) and isHeading()).fetchSemanticsNode().boundsInRoot.top }
            assertEquals(tops.sorted(), tops)

            tap(filterChip)

            waitUntil(timeoutMillis = 5_000) { onAllNodes(row("stairs")).fetchSemanticsNodes().isEmpty() }
            onNode(filterChip).assertDoesNotExist()
        }

    @Test
    fun aChildIsNotOfferedWhatWaitsForAParent() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.olas), TasksStates.ola))

            tap(options)

            onNode(hasText("Everyone") and hasRole(Role.Button)).assertExists()
            onNode(hasText("Waiting") and hasRole(Role.Button)).assertDoesNotExist()
        }

    @Test
    fun theDoneTasksLoadTheirNextPageWhichCanBeTriedAgain() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val older = task(id = "older", title = "Buy a tree", status = TaskStatus.Done)
            val repository = FakeTasksRepository(TasksStates.finished, moreCompleted = listOf(older))
            repository.failNext(IllegalStateException("No connection"))
            show(TasksScreenHost(repository))

            pick("Done")
            waitFor(hasText("Approved by Tomek · 15 points"))
            tap(hasText("The tasks didn't load"))

            waitFor(row("older"))
            assertEquals(listOf<Call>(Call.LoadMoreCompleted, Call.LoadMoreCompleted), repository.calls)
        }

    @Test
    fun tickingMarksTheTaskDoneWithUndo() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task()))
            show(TasksScreenHost(repository, taskViewer()))

            tap(hasTestTag("task-tick-t1"))

            waitFor(hasText("“Take the bins out” is done"))
            waitForCalls(repository, Call.MarkDone("t1"))
            // The row stays, struck through, while the snackbar shows.
            onNode(row("t1")).assertExists()

            tap(undo)

            waitForCalls(repository, Call.MarkDone("t1"), Call.UndoDone("t1"), Call.Refresh("tasks all"))
        }

    @Test
    fun swipingARowRightMarksItDone() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task()))
            show(TasksScreenHost(repository, taskViewer()))

            onNode(row("t1")).performTouchInput { swipeRight() }

            waitForCalls(repository, Call.MarkDone("t1"))
        }

    @Test
    fun undoIsOfferedOnlyWhenTheMemberMayUndo() =
        runDesktopComposeUiTest {
            // Its points were added, so only a Parent may open it again.
            show(TasksScreenHost(FakeTasksRepository(listOf(task(pointsAdded = 5))), taskViewer()))

            tap(hasTestTag("task-tick-t1"))

            waitFor(hasText("“Take the bins out” is done"))
            onNode(undo).assertDoesNotExist()
        }

    @Test
    fun aRepeatingTaskSaysItsNextCopyIsOnTheListAndWhenAnUndoKeptIt() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(repeat = TasksStates.binsRepeat)))
            repository.nextCopyOnUndo = NextTaskOutcome.Kept
            show(TasksScreenHost(repository, taskViewer()))

            tap(hasTestTag("task-tick-t1"))
            waitFor(hasText("“Take the bins out” is done. The next one is on the list. Due 28 Dec 2026."))
            tap(undo)

            waitFor(hasText("The next one was kept. Someone changed it, so it stays on the list."))
        }

    @Test
    fun aViewOnlyMemberCannotTickAnotherMembersTask() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(assigneeId = OTHER)))
            show(TasksScreenHost(repository, taskViewer()))
            pick("Everyone")
            waitFor(row("t1"))

            onNode(hasTestTag("task-tick-t1")).assertIsNotEnabled()
            onNode(row("t1")).performTouchInput { swipeRight() }
            waitForIdle()

            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun aTitleTypedIsAddedForTheMember() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository()
            show(TasksScreenHost(repository, editor))

            onNode(field).performTextInput(" Candles ")
            tap(hasTestTag("tasks-add-typed"))

            waitFor(hasText("Candles added to your tasks"))
            val made = (repository.calls.single() as Call.Create).task
            assertEquals("Candles" to ME, made.title to made.assigneeId)
            onNode(field and hasText("Candles")).assertDoesNotExist()
        }

    @Test
    fun aTitleThatCouldNotBeAddedIsBackInTheField() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val repository = FakeTasksRepository()
            repository.failNext(IllegalStateException("No connection"))
            show(TasksScreenHost(repository, editor))

            onNode(field).performTextInput("Candles")
            tap(hasContentDescription("Add a task for you"))

            waitFor(hasText("Couldn't add “Candles”"))
            waitFor(field and hasText("Candles"))
        }

    @Test
    fun findingATaskOpensIt() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.all)))

            // Jan's, so it isn't among Anna's own.
            onNode(field).performTextInput("STAIRS")
            tap(hasTestTag("task-found-stairs"))

            waitFor(hasTestTag("task-mark-done"))
            waitFor(hasText("Overdue since", substring = true))
        }

    @Test
    fun aTaskOpenedByALinkAndMarkedDoneStaysToSaySo() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val host = show(TasksScreenHost(FakeTasksRepository(listOf(task())), linkedTaskId = "t1"))

            tap(hasTestTag("task-mark-done"))

            waitFor(undo)
            assertEquals(0, host.linkedClosed)
        }

    @Test
    fun underDoneTheFieldFindsOnlyFinishedTasks() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val finished = task(id = "tree", title = "Buy a tree", status = TaskStatus.Done)
            val open = task(id = "stand", title = "Buy a tree stand")
            show(TasksScreenHost(FakeTasksRepository(listOf(open, finished)), editor))
            pick("Done")
            waitFor(hasContentDescription("Find a finished task"))

            onNode(field).performTextInput("tree")

            waitFor(hasTestTag("task-found-tree"))
            onNode(hasTestTag("task-found-stand")).assertDoesNotExist()
            onNode(hasTestTag("tasks-add-typed")).assertDoesNotExist()
        }

    @Test
    fun withoutEditTheFieldOnlyFinds() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(TasksScreenHost(FakeTasksRepository(TasksStates.olas), TasksStates.ola))
            onNode(hasContentDescription("New task")).assertDoesNotExist()

            onNode(field).performTextInput("Candles")

            waitFor(hasText("No task of that name"))
            onNode(hasTestTag("tasks-add-typed")).assertDoesNotExist()
            onNode(hasContentDescription("Add a task for you")).assertDoesNotExist()
        }

    @Test
    fun offlineNothingCanBeAdded() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val offline = FakeNetworkMonitor().apply { network.value = null }
            show(TasksScreenHost(FakeTasksRepository(TasksStates.all), network = offline))

            waitFor(hasText("Offline", substring = true))
            onNode(hasContentDescription("Add when you're online")).assertIsNotEnabled()
            onNode(hasContentDescription("New task")).assertIsNotEnabled()
            onNode(row("boiler")).assertExists()
        }
}
