package com.nothomealone.tasks

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.data.SENT_BACK_REASON_MAX_LENGTH
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.rewards.RewardsRoute
import com.nothomealone.tasks.ui.TasksScreen
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.sheet.TaskSheetActions
import com.nothomealone.tasks.ui.sheet.TaskSheetContent
import com.nothomealone.tasks.ui.sheet.TaskUiState
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Approval and points on Tasks (designs 9.1, 9.4, 9.7): the trophy and the points only while Rewards is on, a
 * Parent's "Waiting for approval" filter with Approve and Send back, Send back's reason, and a Child's Done! sheet.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class TasksApprovalTest {
    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T11:00:00Z")
        }

    private val pushed = mutableListOf<Any>()

    private val navigator =
        object : ShellNavigator {
            override fun push(route: Any) {
                pushed += route
            }

            override fun back() = Unit

            override fun openModule(moduleKey: String) = Unit

            override fun openNotifications() = Unit

            override fun openLink(path: String) = Unit
        }

    private val parentWithoutRewards: TaskViewer = TasksStates.parent.copy(rewardsOn = false)

    /** The whole Tasks screen over [repository] as [viewer], on [view]. */
    private fun ComposeUiTest.showTasks(
        repository: FakeTasksRepository,
        viewer: TaskViewer = TasksStates.parent,
        view: TaskView = TaskView.All,
    ) {
        val viewModel =
            TasksViewModel(repository, FakeMembersRepository(TasksStates.members), flowOf(viewer), flowOf(TasksStates.zone), clock)
        viewModel.onViewChange(view)
        setContent { CalendarStates.Host { TasksScreen(navigator = navigator, viewModel = viewModel) } }
        waitFor(hasTestTag("tasks-list"))
        waitForIdle()
    }

    /** Whether a node has [tag], inside a row's button too, which merges what it holds. */
    private fun ComposeUiTest.exists(tag: String): Boolean =
        onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()

    private fun ComposeUiTest.showWaiting() {
        onNode(hasTestTag("tasks-filter-waiting")).performClick()
        waitFor(hasTestTag("tasks-waiting"))
    }

    @Test
    fun theTrophyAndThePointsShowWhileRewardsIsOn() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all))

            assertTrue(exists("task-points-stairs"))
            assertTrue(onAllNodes(hasContentDescription("10 points"), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty())
            onNode(hasTestTag("tasks-rewards")).performClick()
            waitForIdle()

            assertEquals(listOf<Any>(RewardsRoute), pushed)
        }

    @Test
    fun nothingAboutPointsShowsWhileRewardsIsOff() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all), viewer = parentWithoutRewards)

            listOf("stairs", "bins", "cat", "room").forEach { assertTrue(!exists("task-points-$it")) }
            assertTrue(!exists("tasks-rewards"))
            // Approving needs no Rewards: the filter stays, its cards without points.
            showWaiting()
            assertTrue(exists("task-approve-room"))
            assertTrue(!exists("task-points-room"))
        }

    @Test
    fun aParentsAllViewFiltersTheTasksWaitingForApprovalWithTheirCount() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all))

            assertTrue(onAllNodes(hasContentDescription("2"), useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty())
            showWaiting()

            assertTrue(exists("task-waiting-room"))
            assertTrue(exists("task-waiting-dishes"))
            assertTrue(!exists(taskRowTag("stairs")))
            onNode(hasText("Done by Ola, waiting for a Parent's approval")).assertExists()
            onNode(hasText("14 Dec, 18:20")).assertExists()
        }

    @Test
    fun aChildHasNoWaitingFilter() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all), viewer = taskViewer(rewardsOn = true))

            assertTrue(!exists("tasks-filter"))
        }

    @Test
    fun approvingSaysWhosePointsWereAddedWithUndo() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val repository = FakeTasksRepository(TasksStates.all)
            showTasks(repository)
            showWaiting()

            onNode(hasTestTag("task-approve-room")).performClick()

            waitFor(hasText("Approved: 10 points for Ola"))
            onNode(hasText("Undo") and hasRole(Role.Button)).performClick()
            waitUntil(timeoutMillis = 5_000) {
                repository.calls == listOf(FakeTasksRepository.Call.Approve("room"), FakeTasksRepository.Call.UndoDone("room"))
            }
        }

    @Test
    fun approvingWhileRewardsIsOffSaysNothingOfPoints() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all), viewer = parentWithoutRewards)
            showWaiting()

            onNode(hasTestTag("task-approve-room")).performClick()

            waitFor(hasText("Tidy your room approved."))
        }

    @Test
    fun sendingBackAsksWhyThenSendsTheTrimmedReason() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val repository = FakeTasksRepository(TasksStates.all)
            showTasks(repository)
            showWaiting()
            onNode(hasTestTag("task-send-back-room")).performClick()
            waitFor(hasTestTag("task-send-back-sheet"))

            // A blank reason isn't sent.
            onNode(reason()).performTextInput("   ")
            onNode(hasTestTag("task-send-back-confirm")).performClick()
            waitFor(hasText("Say why the task goes back."))
            assertEquals(emptyList(), repository.calls)

            onNode(reason()).performTextInput("The bed isn't made yet. ")
            onNode(hasTestTag("task-send-back-confirm")).performClick()

            waitFor(hasText("Tidy your room sent back."))
            assertEquals(
                listOf<FakeTasksRepository.Call>(FakeTasksRepository.Call.SendBack("room", "The bed isn't made yet.")),
                repository.calls,
            )
            assertEquals(
                TaskStatus.Open,
                repository.tasks.value
                    .first { it.id == "room" }
                    .status,
            )
        }

    @Test
    fun theReasonStopsAtItsLimit() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val repository = FakeTasksRepository(TasksStates.all)
            showTasks(repository)
            showWaiting()
            onNode(hasTestTag("task-send-back-room")).performClick()
            waitFor(hasTestTag("task-send-back-sheet"))

            onNode(reason()).performTextInput("a".repeat(SENT_BACK_REASON_MAX_LENGTH))
            // Past 200 characters, what is typed doesn't go in.
            onNode(reason()).performTextInput("b")
            onNode(hasTestTag("task-send-back-confirm")).performClick()

            waitUntil(timeoutMillis = 5_000) { repository.calls.isNotEmpty() }
            val sent = repository.calls.single() as FakeTasksRepository.Call.SendBack
            assertEquals("a".repeat(SENT_BACK_REASON_MAX_LENGTH), sent.reason)
        }

    @Test
    fun anotherParentDecidingFirstClosesTheSheetAndSaysTheTaskChanged() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val repository = FakeTasksRepository(TasksStates.all)
            showTasks(repository)
            showWaiting()
            onNode(hasTestTag("task-send-back-room")).performClick()
            waitFor(hasTestTag("task-send-back-sheet"))
            repository.failNext(FakeTasksRepository.stateChanged())

            onNode(reason()).performTextInput("Not yet")
            onNode(hasTestTag("task-send-back-confirm")).performClick()

            waitFor(hasText("The task changed in the meantime, so this wasn't done. It now shows as it is."))
            waitUntil(timeoutMillis = 5_000) { !exists("task-send-back-sheet") }
            assertTrue(FakeTasksRepository.Call.Refresh("tasks all") in repository.calls)
        }

    // The task's sheet.

    private fun ComposeUiTest.showSheet(
        task: Task,
        viewer: TaskViewer,
        events: MutableList<String> = mutableListOf(),
    ) {
        setContent {
            CalendarStates.Host {
                TaskSheetContent(
                    state = rememberBottomSheetState(BottomSheetValue.Expanded),
                    uiState =
                        TaskUiState(
                            task = LoadState.Content(task, FakeTasksRepository.LOADED_AT),
                            members = TasksStates.members.associateBy { it.id },
                            commentCount = 0,
                            viewer = viewer,
                        ),
                    actions =
                        TaskSheetActions(
                            onEdit = { events += "edit" },
                            onApprove = { events += "approve" },
                            onSendBack = { events += "send back" },
                        ),
                )
            }
        }
        waitFor(hasTestTag("task-sheet"))
        waitForIdle()
    }

    @Test
    fun aParentApprovesOrSendsBackAWaitingTaskFromItsSheet() =
        runDesktopComposeUiTest {
            val events = mutableListOf<String>()
            showSheet(TasksStates.room, viewer = TasksStates.parent, events = events)

            onNode(hasTestTag("task-points-room")).assertExists()
            // Edit stays, so a Parent may still change the points while the task waits.
            onNode(hasTestTag("task-edit")).performClick()
            onNode(hasTestTag("task-send-back")).performClick()
            onNode(hasTestTag("task-approve")).performClick()
            waitForIdle()

            assertEquals(listOf("edit", "send back", "approve"), events)
        }

    @Test
    fun aChildMayNotApproveTheirOwnWaitingTask() =
        runDesktopComposeUiTest {
            showSheet(TasksStates.room, viewer = TasksStates.ola)

            assertTrue(!exists("task-approve"))
            assertTrue(!exists("task-send-back"))
            // Whoever marked it done may still undo it.
            assertTrue(exists("task-undo-done"))
        }

    @Test
    fun aViewOnlyParentStillApproves() =
        runDesktopComposeUiTest {
            showSheet(TasksStates.room, viewer = taskViewer(role = MemberRole.Parent, permission = ModulePermission.View))

            assertTrue(exists("task-approve"))
            assertTrue(!exists("task-edit"))
        }

    @Test
    fun theSheetSaysWhyATaskWasSentBack() =
        runDesktopComposeUiTest {
            val sentBack =
                task(
                    sentBack =
                        com.nothomealone.tasks.data
                            .SentBack(FakeTasksRepository.LOADED_AT, "Wipe the table too."),
                )
            showSheet(sentBack, viewer = taskViewer())

            onNode(hasText("Wipe the table too.")).assertExists()
        }

    @Test
    fun theSheetShowsNoPointsWhileRewardsIsOff() =
        runDesktopComposeUiTest {
            showSheet(TasksStates.room, viewer = parentWithoutRewards)

            assertTrue(!exists("task-points-room"))
        }

    // A Child's Done! sheet.

    @Test
    fun aChildTickingATaskWithPointsSeesTheDoneSheetWithUndo() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val piano = TasksStates.olas.first { it.id == "piano" }
            val repository = FakeTasksRepository(listOf(piano), memberId = OTHER).apply { waitsForApproval = true }
            showTasks(repository, viewer = TasksStates.ola, view = TaskView.Mine)

            onNode(hasTestTag("task-tick-piano")).performClick()

            waitFor(hasTestTag("task-well-done"))
            onNode(hasText("Well done, Ola!")).assertExists()
            onNode(hasText("Your points are added once a Parent approves.")).assertExists()
            onNode(hasText("“Practise the piano” is done.")).assertDoesNotExist()
            onNode(hasTestTag("task-well-done-undo")).performClick()
            waitUntil(timeoutMillis = 5_000) {
                repository.calls == listOf(FakeTasksRepository.Call.MarkDone("piano"), FakeTasksRepository.Call.UndoDone("piano"))
            }
        }

    @Test
    fun aChildTickingATaskWhileRewardsIsOffGetsTheSnackbar() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val piano = TasksStates.olas.first { it.id == "piano" }
            showTasks(FakeTasksRepository(listOf(piano), memberId = OTHER), viewer = taskViewer(memberId = OTHER), view = TaskView.Mine)

            onNode(hasTestTag("task-tick-piano")).performClick()

            waitFor(hasText("“Practise the piano” is done.", substring = true))
            assertTrue(!exists("task-well-done"))
        }

    private fun reason() = hasSetTextAction() and hasContentDescription("Reason")
}
