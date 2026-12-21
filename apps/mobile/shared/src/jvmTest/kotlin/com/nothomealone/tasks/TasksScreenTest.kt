package com.nothomealone.tasks

import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.NextTaskOutcome
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.TaskNotices
import com.nothomealone.tasks.ui.TasksContent
import com.nothomealone.tasks.ui.TasksScreenActions
import com.nothomealone.tasks.ui.TasksViewModel
import com.nothomealone.tasks.ui.sheet.TaskSheetActions
import com.nothomealone.tasks.ui.sheet.TaskSheetContent
import com.nothomealone.tasks.ui.sheet.TaskUiState
import com.nothomealone.tasks.ui.sheet.rememberTaskItemActions
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.tasks.ui.today.TasksTodayCardContent
import com.nothomealone.tasks.ui.today.TasksTodayUiState
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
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
 * Tasks' own behaviour: the list's groups (design 9.1), ticking with the Undo snackbar (11.11), the actions the
 * sheet offers each member (9.2), its delete question (11.12) and Today's card (3.1).
 */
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

    /** Monday 21 December 2026 at noon in Warsaw. */
    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T11:00:00Z")
        }

    private val child: TaskViewer = taskViewer()

    private fun undo() = hasText("Undo") and hasRole(Role.Button)

    /** The Tasks screen on [view] over [repository], as [viewer], its snackbar showing the actions' notices. */
    private fun ComposeUiTest.showTasks(
        repository: FakeTasksRepository,
        viewer: TaskViewer = child,
        view: TaskView = TaskView.Mine,
    ) {
        val warsaw = flowOf(TimeZone.of("Europe/Warsaw"))
        val viewModel = TasksViewModel(repository, FakeMembersRepository(TasksStates.members), flowOf(viewer), warsaw, clock)
        viewModel.onViewChange(view)
        setContent {
            CalendarStates.Host {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                val snackbar = rememberSnackbarHostState()
                TaskNotices(actions = viewModel.actions, snackbar = snackbar)
                TasksContent(
                    uiState = uiState,
                    snackbar = snackbar,
                    actions =
                        TasksScreenActions(
                            onTick = { task, done -> if (done) viewModel.actions.markDone(task) else viewModel.actions.undoDone(task) },
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.waitForCalls(
        repository: FakeTasksRepository,
        vararg calls: FakeTasksRepository.Call,
    ) {
        waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }
    }

    @Test
    fun theOpenTasksShowUnderTheirDueGroupsInOrder() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showTasks(FakeTasksRepository(TasksStates.all), viewer = TasksStates.parent, view = TaskView.All)

            val headings = listOf("Overdue", "Today", "This week", "Later", "No due date")
            headings.forEach { waitFor(hasText(it) and isHeading()) }
            val tops = headings.map { onNode(hasText(it) and isHeading()).fetchSemanticsNode().boundsInRoot.top }
            assertEquals(tops.sorted(), tops)
            // Hoover the stairs, due 13 December, is under Overdue, above Today's first task.
            val stairs = onNode(hasTestTag(taskRowTag("stairs"))).fetchSemanticsNode().boundsInRoot.top
            assertTrue(stairs > tops[0] && stairs < tops[1])
            onNode(hasText("Due 13 Dec")).assertExists()
            // The waiting rows say so, as does the filter's chip.
            assertTrue(onAllNodes(hasText("Waiting for approval")).fetchSemanticsNodes().size > 1)
        }

    @Test
    fun tickingMarksTheTaskDoneWithUndo() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(id = "t1")))
            showTasks(repository)

            onNode(hasTestTag("task-tick-t1")).performClick()

            waitFor(hasText("“Take the bins out” is done."))
            waitForCalls(repository, FakeTasksRepository.Call.MarkDone("t1"))
            // The row stays, struck through, while the snackbar shows.
            onNode(hasTestTag(taskRowTag("t1"))).assertExists()

            onNode(undo()).performClick()

            waitForCalls(repository, FakeTasksRepository.Call.MarkDone("t1"), FakeTasksRepository.Call.UndoDone("t1"))
        }

    @Test
    fun swipingARowRightMarksItDone() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(id = "t1")))
            showTasks(repository)

            onNode(hasTestTag(taskRowTag("t1"))).performTouchInput { swipeRight() }

            waitForCalls(repository, FakeTasksRepository.Call.MarkDone("t1"))
        }

    @Test
    fun undoIsOfferedOnlyWhenTheMemberMayUndo() =
        runDesktopComposeUiTest {
            // Its points were added, so only a Parent may open it again.
            val repository = FakeTasksRepository(listOf(task(id = "t1", pointsAdded = 5)))
            showTasks(repository)

            onNode(hasTestTag("task-tick-t1")).performClick()

            waitFor(hasText("“Take the bins out” is done."))
            onNode(undo()).assertDoesNotExist()
        }

    @Test
    fun aRepeatingTaskSaysItsNextCopyIsOnTheList() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(id = "t1", repeat = TasksStates.binsRepeat)))
            showTasks(repository)

            onNode(hasTestTag("task-tick-t1")).performClick()

            waitFor(hasText("“Take the bins out” is done. The next one is on the list. Due 28 Dec 2026."))
        }

    @Test
    fun undoingWhenTheNextCopyWasKeptSaysSo() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(id = "t1", repeat = TasksStates.binsRepeat)))
            repository.nextCopyOnUndo = NextTaskOutcome.Kept
            showTasks(repository)
            onNode(hasTestTag("task-tick-t1")).performClick()
            waitFor(undo())

            onNode(undo()).performClick()

            waitFor(hasText("The next one was kept. Someone changed it, so it stays on the list."))
        }

    @Test
    fun aViewOnlyMemberCannotTickAnotherMembersTask() =
        runDesktopComposeUiTest {
            val repository = FakeTasksRepository(listOf(task(id = "t1", assigneeId = OTHER)))
            showTasks(repository, view = TaskView.All)

            onNode(hasTestTag("task-tick-t1")).performClick()
            waitForIdle()

            assertEquals(emptyList(), repository.calls)
        }

    // The sheet's actions, for each member.

    /**
     * [task]'s sheet as [viewer] sees it, its controls answering into [events], with the actions [router] offers
     * on it.
     */
    private fun ComposeUiTest.showSheet(
        task: Task,
        viewer: TaskViewer,
        events: MutableList<String> = mutableListOf(),
        router: ItemActionRouter = fakeItemActionRouter(chatOn = false),
    ) {
        setContent {
            CalendarStates.Host {
                val snackbar = rememberSnackbarHostState()
                TaskSheetContent(
                    itemActions = rememberTaskItemActions(task, NoNavigation, snackbar, router),
                    snackbar = snackbar,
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
                            onMarkDone = { events += "done" },
                            onUndoDone = { events += "undo" },
                            onDelete = { _, scope -> events += "delete ${scope?.apiValue}" },
                            onShare = { events += "share" },
                        ),
                )
            }
        }
        waitFor(hasTestTag("task-sheet"))
        waitForIdle()
    }

    /** Which of the sheet's actions show: its buttons, then the overflow's items once it opens. */
    private fun ComposeUiTest.shownActions(): Set<String> {
        val buttons = listOf("edit", "done", "undo-done").filter { onAllNodesWithTag("task-$it").fetchSemanticsNodes().isNotEmpty() }
        if (onAllNodesWithTag("task-more").fetchSemanticsNodes().isEmpty()) return buttons.toSet()
        onNode(hasTestTag("task-more")).performClick()
        waitForIdle()
        val items = listOf("share", "delete").filter { onAllNodesWithTag("task-$it").fetchSemanticsNodes().isNotEmpty() }
        return (buttons + items).toSet()
    }

    @Test
    fun aViewOnlyChildMayOnlyMarkTheirOwnTaskDone() =
        runDesktopComposeUiTest {
            showSheet(task(), viewer = child)

            assertEquals(setOf("done"), shownActions())
        }

    @Test
    fun aViewOnlyChildMayDoNothingWithAnotherMembersTask() =
        runDesktopComposeUiTest {
            showSheet(task(assigneeId = OTHER), viewer = child)

            assertEquals(emptySet(), shownActions())
        }

    @Test
    fun theOwnerWithEditMayEditShareAndDeleteTheirPrivateTask() =
        runDesktopComposeUiTest {
            val owner = taskViewer(permission = ModulePermission.Edit)
            showSheet(task(private = true, ownerId = ME), viewer = owner)

            assertEquals(setOf("edit", "done", "share", "delete"), shownActions())
        }

    @Test
    fun aChildWithEditMayNotDeleteAnotherMembersTask() =
        runDesktopComposeUiTest {
            showSheet(task(assigneeId = OTHER), viewer = taskViewer(permission = ModulePermission.Edit))

            assertEquals(setOf("edit", "done"), shownActions())
        }

    @Test
    fun aParentMayDeleteAnotherMembersTaskButNotShareIt() =
        runDesktopComposeUiTest {
            showSheet(task(assigneeId = OTHER), viewer = TasksStates.parent)

            assertEquals(setOf("edit", "done", "delete"), shownActions())
        }

    @Test
    fun anAdminMayDeleteAnotherMembersTask() =
        runDesktopComposeUiTest {
            showSheet(task(assigneeId = OTHER), viewer = taskViewer(isAdmin = true, permission = ModulePermission.Edit))

            assertEquals(setOf("edit", "done", "delete"), shownActions())
        }

    @Test
    fun whoeverMarkedItDoneMayUndoIt() =
        runDesktopComposeUiTest {
            showSheet(task(status = TaskStatus.Done, doneBy = ME), viewer = child)

            assertEquals(setOf("undo-done"), shownActions())
        }

    @Test
    fun aChildMayNotUndoATaskSomeoneElseMarkedDone() =
        runDesktopComposeUiTest {
            showSheet(task(status = TaskStatus.Done, doneBy = OTHER), viewer = child)

            assertEquals(emptySet(), shownActions())
        }

    @Test
    fun aParentMayUndoATaskWhosePointsWereAdded() =
        runDesktopComposeUiTest {
            showSheet(task(assigneeId = OTHER, status = TaskStatus.Done, doneBy = OTHER, pointsAdded = 5), viewer = TasksStates.parent)

            assertEquals(setOf("edit", "undo-done", "delete"), shownActions())
        }

    private val sendToChatItem = hasText("Send to chat") and hasRole(Role.Button)

    private fun ComposeUiTest.openOverflow() {
        onNode(hasTestTag("task-more")).performClick()
        waitForIdle()
    }

    @Test
    fun theOverflowOffersSendToChatWhichOpensOnTheTask() =
        runDesktopComposeUiTest {
            val sendToChat = FakeSendToChat()
            showSheet(task(), viewer = child, router = fakeItemActionRouter(sendToChat))
            openOverflow()

            onNode(sendToChatItem).assertIsEnabled().performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.TASKS, "t1"), "Take the bins out")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateTaskIsNotOfferedToChat() =
        runDesktopComposeUiTest {
            val owner = taskViewer(permission = ModulePermission.Edit)
            showSheet(task(private = true, ownerId = ME), viewer = owner, router = fakeItemActionRouter())
            openOverflow()

            onNode(hasTestTag("task-share")).assertExists()
            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun offlineSendToChatIsOffAndSaysWhy() =
        runDesktopComposeUiTest {
            val offline = FakeNetworkMonitor().apply { network.value = null }
            showSheet(task(), viewer = child, router = fakeItemActionRouter(network = offline))
            openOverflow()

            onNode(sendToChatItem).assertIsNotEnabled()
            onNode(hasText("Needs a connection")).assertExists()
        }

    @Test
    fun deletingAOneOffTaskAsksPlainly() =
        runDesktopComposeUiTest {
            val events = mutableListOf<String>()
            showSheet(task(), viewer = TasksStates.parent, events = events)
            onNode(hasTestTag("task-more")).performClick()
            waitFor(hasTestTag("task-delete"))

            onNode(hasTestTag("task-delete")).performClick()

            waitFor(hasText("Delete this task?"))
            onNode(hasTestTag("task-delete-this")).assertDoesNotExist()
            onNode(hasTestTag("task-delete-confirm")).performClick()
            waitForIdle()
            assertEquals(listOf("delete null"), events)
        }

    @Test
    fun deletingARepeatingTaskAsksWhichCopies() =
        runDesktopComposeUiTest {
            val events = mutableListOf<String>()
            showSheet(TasksStates.bins, viewer = TasksStates.parent, events = events)
            onNode(hasTestTag("task-more")).performClick()
            waitFor(hasTestTag("task-delete"))

            onNode(hasTestTag("task-delete")).performClick()

            waitFor(hasText("Delete this repeating task?"))
            onNode(hasText("This task only")).assertExists()
            onNode(hasTestTag("task-delete-series")).performClick()
            waitForIdle()
            assertEquals(listOf("delete ${DeleteScope.Series.apiValue}"), events)
        }

    // Today's card.

    private fun ComposeUiTest.showCard(tasks: List<Task>) {
        setContent {
            CalendarStates.Host {
                TasksTodayCardContent(
                    uiState =
                        TasksTodayUiState(
                            tasks = LoadState.Content(tasks, FakeTasksRepository.LOADED_AT),
                            today = TasksStates.today,
                            members = TasksStates.members.associateBy { it.id },
                            viewer = child,
                        ),
                    onOpenTasks = {},
                    onOpenTask = {},
                    onTick = { _, _ -> },
                    onRetry = {},
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun todaysCardListsFiveTasksThenCountsTheRest() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            showCard((1..7).map { task(id = "t$it", title = "Task $it", dueDate = TasksStates.today) })

            (1..5).forEach { onNode(hasTestTag(taskRowTag("t$it"))).assertExists() }
            onNode(hasTestTag(taskRowTag("t6"))).assertDoesNotExist()
            onNode(hasText("2 more")).assertExists()
        }

    @Test
    fun todaysCardHasNoContentWithNothingDue() {
        val due = TasksTodayUiState(tasks = LoadState.Content(listOf(task()), FakeTasksRepository.LOADED_AT))

        assertEquals(false, due.copy(tasks = LoadState.Content(emptyList(), FakeTasksRepository.LOADED_AT)).hasContent)
        assertEquals(true, due.hasContent)
        assertEquals(null, TasksTodayUiState().hasContent)
    }
}
