package com.nothomealone.tasks.ui

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.tasks_list_empty_all
import com.nothomealone.resources.tasks_list_empty_all_title
import com.nothomealone.resources.tasks_list_empty_completed
import com.nothomealone.resources.tasks_list_empty_completed_title
import com.nothomealone.resources.tasks_list_empty_mine
import com.nothomealone.resources.tasks_list_empty_waiting
import com.nothomealone.resources.tasks_list_empty_waiting_title
import com.nothomealone.resources.tasks_list_filter_every
import com.nothomealone.resources.tasks_list_filter_waiting
import com.nothomealone.resources.tasks_list_load_failed
import com.nothomealone.resources.tasks_list_load_failed_title
import com.nothomealone.resources.tasks_list_mobile_all_done
import com.nothomealone.resources.tasks_list_mobile_rewards
import com.nothomealone.resources.tasks_list_new_task
import com.nothomealone.resources.tasks_list_retry
import com.nothomealone.resources.tasks_list_title
import com.nothomealone.resources.tasks_task_not_found
import com.nothomealone.resources.tasks_views_all
import com.nothomealone.resources.tasks_views_completed
import com.nothomealone.resources.tasks_views_mine
import com.nothomealone.shell.OwnViewModelStore
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.tasks.TaskCommentsRoute
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.waitingCount
import com.nothomealone.tasks.data.waitingForApproval
import com.nothomealone.tasks.rewards.RewardsRoute
import com.nothomealone.tasks.ui.form.TaskFormRequest
import com.nothomealone.tasks.ui.form.TaskFormSheet
import com.nothomealone.tasks.ui.sheet.TaskSheet
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Design 9.1, Tasks' root, opened from More: [TasksContent] wired to [viewModel], with the sheets it opens. A
 * row opens its task's sheet (9.2), whose Edit opens the form (9.3), as New task does; a save opens the sheet on
 * the task saved. The sheet's Comments push the thread (9.6). Given a [linkedTaskId], its sheet is open at
 * first, and [onLinkedTaskClosed] follows once it, or the form opened from it, closed. A waiting task's Send back
 * asks why in its own sheet (9.4); the trophy, while Rewards is on, pushes Points and rewards (9.5).
 */
@Composable
fun TasksScreen(
    navigator: ShellNavigator,
    linkedTaskId: String? = null,
    onLinkedTaskClosed: () -> Unit = {},
    viewModel: TasksViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val scope = rememberCoroutineScope()
    // Saved, so the sheet is open again when the member comes back from its comments.
    var opened by rememberSaveable { mutableStateOf(linkedTaskId) }
    var fromLink by rememberSaveable { mutableStateOf(linkedTaskId != null) }
    var form by remember { mutableStateOf<TaskFormRequest?>(null) }
    var sendingBack by remember { mutableStateOf<Task?>(null) }
    val closeLinked = {
        if (fromLink) {
            fromLink = false
            onLinkedTaskClosed()
        }
    }
    TaskNotices(actions = viewModel.actions, snackbar = snackbar, members = uiState.members)
    TasksContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            TasksScreenActions(
                onViewChange = viewModel::onViewChange,
                onRefresh = viewModel::refresh,
                onLoadMore = viewModel::loadMore,
                onTick = { task, done -> if (done) viewModel.actions.markDone(task) else viewModel.actions.undoDone(task) },
                onOpen = { opened = it.id },
                onNewTask = { form = TaskFormRequest.New },
                onWaitingOnlyChange = viewModel::onWaitingOnlyChange,
                onApprove = viewModel.actions::approve,
                onSendBack = { sendingBack = it },
                onOpenRewards = { navigator.push(RewardsRoute) },
            ),
    )
    // Each sheet's view models go with it, so opening one again starts afresh.
    opened?.let { taskId ->
        key(taskId) {
            OwnViewModelStore {
                TaskSheet(
                    taskId = taskId,
                    actions = viewModel.actions,
                    onDismiss = {
                        opened = null
                        closeLinked()
                    },
                    onEdit = { task ->
                        opened = null
                        form = TaskFormRequest.Edit(task)
                    },
                    onOpenComments = { task -> navigator.push(TaskCommentsRoute(task.id)) },
                    onGone = { scope.launch { snackbar.show(getString(Res.string.tasks_task_not_found)) } },
                    onSendBack = { task ->
                        opened = null
                        sendingBack = task
                    },
                )
            }
        }
    }
    sendingBack?.let { task ->
        key(task.id) {
            SendBackSheet(
                task = task,
                showsPoints = uiState.viewer.showsPoints,
                onSend = { reason -> viewModel.actions.sendBack(task, reason) },
                onDismiss = {
                    sendingBack = null
                    closeLinked()
                },
            )
        }
    }
    form?.let { request ->
        key(request) {
            OwnViewModelStore {
                TaskFormSheet(
                    request = request,
                    onDismiss = {
                        form = null
                        if (opened == null) closeLinked()
                    },
                    onSaved = { task ->
                        form = null
                        opened = task.id
                    },
                )
            }
        }
    }
}

/** What the Tasks screen's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class TasksScreenActions(
    val onViewChange: (TaskView) -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    /** Completed's next page, as its list nears its end. */
    val onLoadMore: () -> Unit = {},
    /** A row's tick, or a swipe: true marks the task done, false opens it again. */
    val onTick: (Task, Boolean) -> Unit = { _, _ -> },
    val onOpen: (Task) -> Unit = {},
    val onNewTask: () -> Unit = {},
    /** A Parent's All view: every task, or only those waiting for approval. */
    val onWaitingOnlyChange: (Boolean) -> Unit = {},
    val onApprove: (Task) -> Unit = {},
    /** Opens the sheet asking why the task goes back. */
    val onSendBack: (Task) -> Unit = {},
    /** The trophy: Points and rewards. */
    val onOpenRewards: () -> Unit = {},
)

/**
 * The tasks as drawn from [uiState] (design 9.1): the top bar with the trophy while Rewards is on, the views'
 * switch, a Parent's "Every task" and "Waiting for approval" filter on All with how many wait, then the view's
 * tasks, which a pull loads again: an open view's under Overdue, Today, This week, Later and No due date, or with
 * the filter on, each waiting task as a card to approve or send back (9.4); Completed's newest first, its older
 * ones loading as the list nears its end. With nothing to show, the view's empty state (11.6). With edit, the New
 * task button; [snackbar]'s snackbars show over the list.
 */
@Composable
internal fun TasksContent(
    uiState: TasksUiState,
    snackbar: SnackbarHostState,
    actions: TasksScreenActions,
    modifier: Modifier = Modifier,
) {
    val mayEdit = uiState.viewer.mayEdit
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TabRootTopBar(title = stringResource(Res.string.tasks_list_title), actions = { TopBarActions(uiState, actions) })
        ViewSwitch(view = uiState.view, onViewChange = actions.onViewChange)
        if (uiState.filtersWaiting) WaitingFilter(uiState = uiState, onWaitingOnlyChange = actions.onWaitingOnlyChange)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.tasks,
                errorTitle = stringResource(Res.string.tasks_list_load_failed_title),
                onRetry = actions.onRefresh,
                skeleton = { TasksSkeleton() },
                isEmpty = { list -> if (uiState.showsWaiting) waitingCount(list.tasks) == 0 else list.tasks.isEmpty() },
                empty = { RefreshableLists(onRefresh = actions.onRefresh) { TasksEmpty(uiState.view, uiState.showsWaiting) } },
            ) { list ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    if (uiState.showsWaiting) {
                        WaitingTasks(
                            tasks = waitingForApproval(list.tasks),
                            uiState = uiState,
                            actions = actions,
                            bottomRoom = if (mayEdit) FAB_ROOM else NhaSpacing.space4,
                        )
                    } else {
                        TaskListBody(uiState = uiState, list = list, actions = actions)
                    }
                }
            }
            if (mayEdit) {
                // The button moves up over a snackbar, so Undo stays in reach (design 11.11).
                val lift by animateDpAsState(
                    targetValue = if (snackbar.currentSnackbar != null) SNACKBAR_ROOM else 0.dp,
                    animationSpec = if (NhaTheme.reducedMotion) snap() else tween(NhaDuration.durationBase, easing = NhaEasing.easeOut),
                )
                ExtendedFab(
                    icon = Res.drawable.ic_plus,
                    text = stringResource(Res.string.tasks_list_new_task),
                    onClick = actions.onNewTask,
                    modifier =
                        Modifier
                            .align(Alignment.BottomEnd)
                            .padding(bottom = lift)
                            .padding(NhaSpacing.space4)
                            .testTag("tasks-fab"),
                )
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** The trophy, while Rewards is on, which opens Points and rewards (design 9.5). */
@Composable
private fun RowScope.TopBarActions(
    uiState: TasksUiState,
    actions: TasksScreenActions,
) {
    if (uiState.viewer.rewardsOn) {
        IconButton(
            icon = Res.drawable.ic_trophy,
            contentDescription = stringResource(Res.string.tasks_list_mobile_rewards),
            onClick = actions.onOpenRewards,
            modifier = Modifier.testTag("tasks-rewards"),
        )
    }
}

/** A Parent's filter on All: every task, or those waiting for their approval, with how many wait. */
@Composable
private fun WaitingFilter(
    uiState: TasksUiState,
    onWaitingOnlyChange: (Boolean) -> Unit,
) {
    val count = (uiState.tasks as? LoadState.Content)?.data?.tasks?.let(::waitingCount) ?: 0
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4).testTag("tasks-filter"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Chip(
            text = stringResource(Res.string.tasks_list_filter_every),
            selected = !uiState.waitingOnly,
            onSelectedChange = { onWaitingOnlyChange(false) },
            modifier = Modifier.testTag("tasks-filter-every"),
        )
        Chip(
            text = stringResource(Res.string.tasks_list_filter_waiting),
            selected = uiState.waitingOnly,
            onSelectedChange = { onWaitingOnlyChange(true) },
            trailing = if (count > 0) ({ Count(count) }) else null,
            modifier = Modifier.testTag("tasks-filter-waiting"),
        )
    }
}

@Composable
private fun ViewSwitch(
    view: TaskView,
    onViewChange: (TaskView) -> Unit,
) {
    val labels =
        mapOf(
            TaskView.Mine to stringResource(Res.string.tasks_views_mine),
            TaskView.All to stringResource(Res.string.tasks_views_all),
            TaskView.Completed to stringResource(Res.string.tasks_views_completed),
        )
    SegmentedControl(
        options = TaskView.entries,
        selected = view,
        onSelectedChange = onViewChange,
        optionLabel = { labels.getValue(it) },
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space1)
                .testTag("tasks-views"),
    )
}

@Composable
private fun TaskListBody(
    uiState: TasksUiState,
    list: TaskList,
    actions: TasksScreenActions,
) {
    val today = uiState.today ?: return
    val listState = rememberLazyListState()
    val completed = uiState.view == TaskView.Completed
    if (completed) {
        LoadMoreAtEnd(listState = listState, hasMore = list.hasMore && uiState.loadMore == LoadMore.Idle, onLoadMore = actions.onLoadMore)
    }
    val row: @Composable (Task) -> Unit = { task ->
        TaskRow(
            task = task,
            today = today,
            members = uiState.members,
            mayTick = if (task.status == TaskStatus.Open) uiState.viewer.mayMarkDone(task) else uiState.viewer.mayUndoDone(task),
            onTick = { done -> actions.onTick(task, done) },
            onOpen = { actions.onOpen(task) },
            tall = uiState.tallRows,
            pointsSlot = {
                if (uiState.viewer.showsPoints && task.points > 0) {
                    PointsBadge(taskId = task.id, points = task.points, compact = true, accent = uiState.tallRows)
                }
            },
        )
    }
    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize().testTag("tasks-list"),
        contentPadding = PaddingValues(bottom = FAB_ROOM),
    ) {
        if (completed) {
            items(list.tasks, key = { it.id }) { row(it) }
            item(key = "load-more") { LoadMoreFooter(uiState.loadMore, list.hasMore, actions.onLoadMore) }
        } else {
            uiState.groupsOf(list.tasks).forEach { group ->
                item(key = "group-${group.group}") { GroupHeading(group.group, group.tasks.size) }
                items(group.tasks, key = { it.id }) { row(it) }
            }
        }
    }
}

/** Calls [onLoadMore] once the list's last rows come into view while [hasMore]. */
@Composable
private fun LoadMoreAtEnd(
    listState: LazyListState,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
) {
    val currentOnLoadMore by rememberUpdatedState(onLoadMore)
    LaunchedEffect(listState, hasMore) {
        if (!hasMore) return@LaunchedEffect
        snapshotFlow {
            val layout = listState.layoutInfo
            val last = layout.visibleItemsInfo.lastOrNull()?.index ?: 0
            layout.totalItemsCount > 0 && last >= layout.totalItemsCount - LOAD_MORE_AHEAD
        }.distinctUntilChanged()
            .filter { it }
            .collect { currentOnLoadMore() }
    }
}

/** Completed's foot: a spinner while older tasks load, or why they didn't with "Try again". */
@Composable
private fun LoadMoreFooter(
    loadMore: LoadMore,
    hasMore: Boolean,
    onLoadMore: () -> Unit,
) {
    when {
        loadMore == LoadMore.Failed -> {
            Alert(
                text = stringResource(Res.string.tasks_list_load_failed),
                variant = AlertVariant.Danger,
                modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                action = {
                    Button(text = stringResource(Res.string.tasks_list_retry), onClick = onLoadMore, variant = ButtonVariant.Secondary)
                },
            )
        }

        hasMore -> {
            Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4), contentAlignment = Alignment.Center) { Spinner() }
        }
    }
}

/** A due group's heading over its rows, with how many it holds; Overdue's in the danger colour. */
@Composable
private fun GroupHeading(
    group: DueGroup,
    count: Int,
) {
    val colors = NhaTheme.colors
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space4, top = NhaSpacing.space4, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(dueGroupTitle(group)),
            style = NhaTheme.typography.label,
            color = if (group == DueGroup.Overdue) colors.destructiveText else colors.mutedForeground,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = count.toString(), style = NhaTheme.typography.caption, color = colors.subtleForeground)
    }
}

/**
 * A view with no task (design 11.6): My tasks cleared, "All done" with the green tick, as the list isn't new;
 * All, Completed and the [waiting] filter in the web's words.
 */
@Composable
private fun TasksEmpty(
    view: TaskView,
    waiting: Boolean,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        when {
            waiting -> {
                EmptyState(
                    icon = Res.drawable.ic_clock,
                    title = stringResource(Res.string.tasks_list_empty_waiting_title),
                    text = stringResource(Res.string.tasks_list_empty_waiting),
                    modifier = Modifier.fillMaxWidth().testTag("tasks-empty"),
                )
            }

            else -> {
                TasksViewEmpty(view)
            }
        }
    }
}

@Composable
private fun TasksViewEmpty(view: TaskView) {
    Column(modifier = Modifier.fillMaxWidth()) {
        when (view) {
            TaskView.Mine -> {
                EmptyState(
                    icon = Res.drawable.ic_check,
                    title = stringResource(Res.string.tasks_list_mobile_all_done),
                    text = stringResource(Res.string.tasks_list_empty_mine),
                    positive = true,
                    modifier = Modifier.fillMaxWidth().testTag("tasks-empty"),
                )
            }

            TaskView.All -> {
                EmptyState(
                    icon = Res.drawable.ic_list_checks,
                    title = stringResource(Res.string.tasks_list_empty_all_title),
                    text = stringResource(Res.string.tasks_list_empty_all),
                    modifier = Modifier.fillMaxWidth().testTag("tasks-empty"),
                )
            }

            TaskView.Completed -> {
                EmptyState(
                    icon = Res.drawable.ic_circle_check,
                    title = stringResource(Res.string.tasks_list_empty_completed_title),
                    text = stringResource(Res.string.tasks_list_empty_completed),
                    modifier = Modifier.fillMaxWidth().testTag("tasks-empty"),
                )
            }
        }
    }
}

/** Rows in the shape of tasks, while the view first loads (design 11.1). */
@Composable
private fun TasksSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space5),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADING_WIDTH).height(NhaSpacing.space3))
            repeat(SKELETON_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                    SkeletonCircle(size = NhaSpacing.space7)
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space3Point5))
                        Skeleton(modifier = Modifier.fillMaxWidth(LINE_WIDTH).height(NhaSpacing.space3))
                    }
                    SkeletonCircle(size = NhaSpacing.space6)
                }
            }
        }
    }
}

/** How far the New task button moves up while a snackbar shows: the snackbar's height and its room below. */
private val SNACKBAR_ROOM = 64.dp

/** Room under the list for the New task button, so the last row can scroll clear of it. */
private val FAB_ROOM = 88.dp

/** How many rows before the end Completed asks for its next page. */
private const val LOAD_MORE_AHEAD = 5
private const val SKELETON_ROWS = 6
private const val HEADING_WIDTH = 0.25f
private const val TITLE_WIDTH = 0.7f
private const val LINE_WIDTH = 0.4f
