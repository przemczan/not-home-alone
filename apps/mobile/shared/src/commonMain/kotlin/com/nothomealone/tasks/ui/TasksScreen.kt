package com.nothomealone.tasks.ui

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_today_add_failed
import com.nothomealone.resources.tasks_list_empty_all_title
import com.nothomealone.resources.tasks_list_empty_mine_title
import com.nothomealone.resources.tasks_list_groups_done
import com.nothomealone.resources.tasks_list_mobile_everyone
import com.nothomealone.resources.tasks_list_mobile_getting
import com.nothomealone.resources.tasks_list_mobile_newest_first
import com.nothomealone.resources.tasks_list_mobile_nothing_to_approve
import com.nothomealone.resources.tasks_list_mobile_status_due_today
import com.nothomealone.resources.tasks_list_mobile_status_open
import com.nothomealone.resources.tasks_list_mobile_status_overdue
import com.nothomealone.resources.tasks_list_mobile_status_to_approve
import com.nothomealone.resources.tasks_list_mobile_status_today
import com.nothomealone.resources.tasks_list_mobile_status_waiting
import com.nothomealone.resources.tasks_list_mobile_waiting_for_you
import com.nothomealone.resources.tasks_list_title
import com.nothomealone.resources.tasks_today_mobile_added
import com.nothomealone.resources.tasks_today_none
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.dueGroupOf
import com.nothomealone.tasks.data.waitingCount
import com.nothomealone.tasks.rewards.RewardsRoute
import com.nothomealone.tasks.ui.form.TaskFormRequest
import com.nothomealone.tasks.ui.task.rememberTaskPanelsState
import com.nothomealone.tasks.ui.task.taskPanel
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Tasks: [TasksContent] wired to [viewModel], with the panels it opens. Given a [linkedTaskId], that task is open at
 * first, and [onLinkedTaskClosed] follows once it, or the form opened from it, closed. Marked done, decided on or deleted
 * there, the screen stays: it sends that and says what came of it, with Undo or the Done! panel.
 */
@Composable
fun TasksScreen(
    navigator: ShellNavigator,
    startsOn: TasksFilter = TasksFilter.Yours,
    linkedTaskId: String? = null,
    onLinkedTaskClosed: () -> Unit = {},
    viewModel: TasksViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val find = rememberFindText()
    val panels = remember { TasksPanels() }
    val taskPanels = rememberTaskPanelsState(linkedTaskId)
    val wellDone = remember { WellDoneState() }
    var fromLink by rememberSaveable { mutableStateOf(linkedTaskId != null) }
    var started by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(viewModel) {
        if (!started && startsOn != TasksFilter.Yours) viewModel.onFilterChange(startsOn)
        started = true
    }
    TaskNotices(actions = viewModel.actions, snackbar = snackbar, wellDone = wellDone, members = uiState.members)
    TitlesAdded(viewModel, find, snackbar)
    val openPanel =
        wellDonePanel(wellDone, viewModel.actions, uiState.members)
            ?: taskPanel(
                state = taskPanels,
                actions = viewModel.actions,
                today = uiState.today,
                zone = uiState.zone,
                navigator = navigator,
                snackbar = snackbar,
                onAllClosed = { acted ->
                    if (fromLink) {
                        fromLink = false
                        if (!acted) onLinkedTaskClosed()
                    }
                },
            )
    TasksContent(
        uiState = uiState,
        snackbar = snackbar,
        find = find,
        panels = panels,
        openPanel = openPanel,
        actions =
            TasksScreenActions(
                onFilterChange = viewModel::onFilterChange,
                onRefresh = viewModel::refresh,
                onLoadMore = viewModel::loadMore,
                onTick = { task, done -> if (done) viewModel.actions.markDone(task) else viewModel.actions.undoDone(task) },
                onApprove = viewModel.actions::approve,
                onApproveAll = viewModel.actions::approveAll,
                onOpen = { taskPanels.open(it.id) },
                onNewTask = { taskPanels.startForm(TaskFormRequest.New()) },
                onAdd = viewModel::addTask,
                onOpenRewards = { navigator.push(RewardsRoute) },
            ),
    )
}

/** Says what came of each title typed; one that wasn't added goes back to the field, unless the member typed on. */
@Composable
private fun TitlesAdded(
    viewModel: TasksViewModel,
    find: FindText,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(viewModel, find, snackbar) {
        viewModel.titlesAdded.collect { outcome ->
            val said =
                when (outcome) {
                    is TitleAdded.Added -> {
                        getString(Res.string.tasks_today_mobile_added, outcome.task.title)
                    }

                    is TitleAdded.Failed -> {
                        if (find.input.text.isEmpty()) find.input.setTextAndPlaceCursorAtEnd(outcome.title)
                        getString(Res.string.mobile_today_add_failed, outcome.title)
                    }
                }
            launch { snackbar.show(said) }
        }
    }
}

/** What the Tasks screen's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class TasksScreenActions(
    val onFilterChange: (TasksFilter) -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** The done tasks' next page, as the list nears its end. */
    val onLoadMore: () -> Unit = {},
    /** A row's tick, or a swipe: true marks the task done, false opens it again. */
    val onTick: (Task, Boolean) -> Unit = { _, _ -> },
    /** A waiting row's circle, or a swipe. */
    val onApprove: (Task) -> Unit = {},
    /** Every task waiting for approval. */
    val onApproveAll: (List<Task>) -> Unit = {},
    val onOpen: (Task) -> Unit = {},
    /** The new task form. */
    val onNewTask: () -> Unit = {},
    /** A title typed: a task for the member themselves, at once. */
    val onAdd: (title: String) -> Unit = {},
    /** Points and rewards. */
    val onOpenRewards: () -> Unit = {},
)

/**
 * The tasks as drawn from [uiState]: the member's own at first, or those the filter picked in the options holds, which a
 * chip under the header names and takes off. The dock's field finds an open task or adds one for the member; its plus
 * opens the form. [openPanel] is a task's, the form's or the Done! panel, which goes before the screen's own [panels].
 */
@Composable
internal fun TasksContent(
    uiState: TasksUiState,
    actions: TasksScreenActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    find: FindText = rememberFindText(),
    panels: TasksPanels = remember { TasksPanels() },
    openPanel: DockPanel? = null,
    reminderTime: @Composable () -> String? = { reminderDayTime() },
) {
    val chip = filterChip(uiState.filter)
    ScreenLayout(
        title = stringResource(Res.string.tasks_list_title),
        status = tasksStatus(uiState),
        filters =
            chip?.let {
                {
                    ChipRow {
                        ActiveFilterChip(
                            text = stringResource(it),
                            onRemove = { actions.onFilterChange(TasksFilter.Yours) },
                            modifier = Modifier.testTag("tasks-filter"),
                        )
                    }
                }
            },
        dock = { dock ->
            MainScreenDock(
                state = dock,
                snackbar = snackbar,
                panel = openPanel ?: tasksPanel(panels, uiState, find, actions, snackbar, reminderTime),
            ) { TasksDockRow(uiState, find, panels, actions) }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { TasksBody(uiState, actions, padding) }
    }
}

/** What the chip under the header says; the member's own tasks are the screen itself, so they have none. */
private fun filterChip(filter: TasksFilter): StringResource? =
    when (filter) {
        TasksFilter.Yours -> null
        TasksFilter.Everyone -> Res.string.tasks_list_mobile_everyone
        TasksFilter.Waiting -> Res.string.tasks_list_mobile_waiting_for_you
        TasksFilter.Done -> Res.string.tasks_list_groups_done
    }

@Composable
private fun tasksStatus(uiState: TasksUiState): ScreenStatus =
    loadedStatus(uiState.loaded, uiState.offline, uiState.zone, Res.string.tasks_list_mobile_getting) { list ->
        ScreenStatus(
            when (uiState.filter) {
                TasksFilter.Yours -> {
                    yoursStatus(uiState)
                }

                TasksFilter.Everyone -> {
                    everyoneStatus(list.tasks, uiState)
                }

                TasksFilter.Waiting -> {
                    counted(Res.string.tasks_list_mobile_status_to_approve, uiState.waiting.size)
                        ?: stringResource(Res.string.tasks_list_mobile_nothing_to_approve)
                }

                TasksFilter.Done -> {
                    stringResource(Res.string.tasks_list_mobile_newest_first)
                }
            },
        )
    }

/** "1 overdue · 4 today · 2 to approve". */
@Composable
private fun yoursStatus(uiState: TasksUiState): String {
    val yours = uiState.yours
    val waits =
        if (uiState.approves) {
            counted(Res.string.tasks_list_mobile_status_to_approve, uiState.waiting.size)
        } else {
            counted(Res.string.tasks_list_mobile_status_waiting, waitingCount(yours))
        }
    val today = if (uiState.approves) Res.string.tasks_list_mobile_status_today else Res.string.tasks_list_mobile_status_due_today
    val parts =
        listOfNotNull(
            counted(Res.string.tasks_list_mobile_status_overdue, uiState.dueIn(DueGroup.Overdue, yours)),
            counted(today, uiState.dueIn(DueGroup.Today, yours)),
            waits,
        )
    return when {
        parts.isNotEmpty() -> parts.joinToString(" · ")
        yours.isEmpty() -> stringResource(Res.string.tasks_list_empty_mine_title)
        else -> stringResource(Res.string.tasks_today_none)
    }
}

/** "47 open · 9 due today". */
@Composable
private fun everyoneStatus(
    tasks: List<Task>,
    uiState: TasksUiState,
): String =
    listOfNotNull(
        counted(Res.string.tasks_list_mobile_status_open, tasks.count { it.status == TaskStatus.Open }),
        counted(Res.string.tasks_list_mobile_status_due_today, uiState.dueIn(DueGroup.Today, tasks)),
    ).joinToString(" · ").ifEmpty { stringResource(Res.string.tasks_list_empty_all_title) }

private fun TasksUiState.dueIn(
    group: DueGroup,
    tasks: List<Task>,
): Int = if (today == null) 0 else tasks.count { it.status == TaskStatus.Open && dueGroupOf(it, today) == group }

/** [text] with its [count]; null for none. */
@Composable
private fun counted(
    text: StringResource,
    count: Int,
): String? = if (count == 0) null else stringResource(text, count.toString())
