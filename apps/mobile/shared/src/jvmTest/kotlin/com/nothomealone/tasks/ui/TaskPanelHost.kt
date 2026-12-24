package com.nothomealone.tasks.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.TasksStates
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.task.TaskPanelsState
import com.nothomealone.tasks.ui.task.TaskSubPanel
import com.nothomealone.tasks.ui.task.TaskViewModel
import com.nothomealone.tasks.ui.task.openedTaskPanel
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf

/** One of Tasks' panels over a plain list, as a screen's dock shows it; [panel] answers null once it closed. */
@Composable
internal fun TaskPanelHost(panel: @Composable (SnackbarHostState) -> DockPanel?) {
    val snackbar = rememberSnackbarHostState()
    ScreenLayout(
        title = "Tasks",
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = panel(snackbar)) {
                DockFieldRow(state = rememberTextFieldState(), placeholder = "Find or add a task")
            }
        },
    ) { padding ->
        Column(Modifier.padding(padding)) {
            listOf("Take the bins out", "Water the plants", "Wrap the presents").forEach { ScreenRow(title = it) }
        }
    }
}

/**
 * [task]'s panel for a screen's dock at [TasksStates]' time, or what is open [over] it, as [viewer] sees it, on its view
 * model over [repository]; [router] offers other modules' actions among its options.
 */
@Composable
internal fun openedTask(
    task: Task,
    snackbar: SnackbarHostState,
    over: TaskSubPanel? = null,
    viewer: TaskViewer = TasksStates.parent,
    repository: FakeTasksRepository = remember { FakeTasksRepository(listOf(task)) },
    router: ItemActionRouter = remember { fakeItemActionRouter(chatOn = false) },
    comments: @Composable () -> CommentsViewModel = { error("not opened here") },
): DockPanel? {
    val scope = rememberCoroutineScope()
    val state = remember { TaskPanelsState(task.id).apply { this.over = over } }
    if (state.opened == null) return null
    return openedTaskPanel(
        state = state,
        viewModel = remember { TaskViewModel(task.id, repository, FakeMembersRepository(TasksStates.members), flowOf(viewer)) },
        comments = comments,
        actions = remember { TaskActions(repository, MutableStateFlow(viewer), scope) },
        today = TasksStates.today,
        zone = TasksStates.zone,
        navigator = NoNavigation,
        snackbar = snackbar,
        itemActionRouter = router,
        clock = TasksStates.clock,
    )
}

/** Taps [node] once it shows, scrolling to it first when it is [below] what the panel shows. */
@OptIn(ExperimentalTestApi::class)
internal fun ComposeUiTest.tap(
    node: SemanticsMatcher,
    below: Boolean = false,
) {
    waitFor(node)
    onNode(node).apply { if (below) performScrollTo() }.performClick()
    waitForIdle()
}
