package com.nothomealone.tasks.ui.task

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.comments.commentsPanel
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_task_mobile_deleted
import com.nothomealone.resources.tasks_task_mobile_saved
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.ui.TaskActions
import com.nothomealone.tasks.ui.actionErrorText
import com.nothomealone.tasks.ui.comments.TaskCommentsViewModel
import com.nothomealone.tasks.ui.form.TaskFormRequest
import com.nothomealone.tasks.ui.form.taskFormPanel
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/** What is open over a task's own panel. */
internal enum class TaskSubPanel { Options, Delete, SendBack, Comments }

/** Which of a screen's task panels is open: a task's with what opened over it, the form, or neither. */
@Stable
class TaskPanelsState(
    opened: String? = null,
    form: TaskFormRequest? = null,
) {
    /** The id of the task open. */
    var opened: String? by mutableStateOf(opened)
        private set
    var form: TaskFormRequest? by mutableStateOf(form)
        private set

    /** What is open over the task; null for the task itself. */
    internal var over: TaskSubPanel? by mutableStateOf(null)

    fun open(taskId: String) {
        opened = taskId
        over = null
    }

    /** Opens the form for [request]. The task it was opened from waits under it, so Back returns there. */
    fun startForm(request: TaskFormRequest) {
        form = request
        over = null
    }

    internal fun closeTask() {
        opened = null
        over = null
    }

    internal fun closeForm() {
        form = null
    }

    /** The form gives way to the task it saved. */
    internal fun showSaved(task: Task) {
        closeForm()
        open(task.id)
    }
}

/** The panels' state, the task open saved, so its panel is open again when the member comes back to the screen. */
@Composable
fun rememberTaskPanelsState(opened: String? = null): TaskPanelsState = rememberSaveable(saver = taskPanelsSaver) { TaskPanelsState(opened) }

/** The task open by its id, "" for none. */
private val taskPanelsSaver: Saver<TaskPanelsState, String> =
    Saver(save = { it.opened.orEmpty() }, restore = { TaskPanelsState(it.ifEmpty { null }) })

/**
 * The panel for a screen's dock while a task or the form is open through [state] (designs 9.2 to 9.6), or null: the
 * form ([taskFormPanel]), whose save opens the task saved, or the task, its options, the question before deleting it,
 * why it goes back or its comments. Back closes one of them at a time. Marking done and a Parent's approval go through
 * the screen's [actions]. The task's view models live as long as it is open, so one opened again starts afresh.
 *
 * [onAllClosed] follows once the last of them closed.
 */
@Composable
fun taskPanel(
    state: TaskPanelsState,
    actions: TaskActions,
    today: LocalDate?,
    zone: TimeZone,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onAllClosed: () -> Unit = {},
): DockPanel? {
    // The screen's: what is said outlives the panel.
    val scope = LocalLifecycleOwner.current.lifecycleScope
    val form = state.form
    if (form != null) {
        return taskFormPanel(
            request = form,
            snackbar = snackbar,
            onClose = {
                state.closeForm()
                if (state.opened == null) onAllClosed()
            },
            onSaved = { task ->
                state.showSaved(task)
                when (form) {
                    is TaskFormRequest.New -> {
                        actions.sayAdded(task)
                    }

                    is TaskFormRequest.Edit -> {
                        if (task != form.task) {
                            scope.launch { snackbar.show(getString(Res.string.tasks_task_mobile_saved, task.title)) }
                        }
                    }
                }
            },
        )
    }
    val opened = state.opened ?: return null
    val owner = rememberOwnViewModelStoreOwner(opened)
    return openedTaskPanel(
        state = state,
        viewModel = koinViewModel(viewModelStoreOwner = owner) { parametersOf(opened) },
        comments = {
            val task: TaskCommentsViewModel = koinViewModel(viewModelStoreOwner = owner) { parametersOf(opened) }
            koinViewModel(viewModelStoreOwner = owner) { parametersOf(task.source) }
        },
        actions = actions,
        today = today,
        zone = zone,
        navigator = navigator,
        snackbar = snackbar,
        onDeleted = { task -> scope.launch { snackbar.show(getString(Res.string.tasks_task_mobile_deleted, task.title)) } },
        onAllClosed = onAllClosed,
    )
}

/** A sheet of the old design, though what opens it stands in the new design's dock. */
@Composable
private fun OldDesign(content: @Composable () -> Unit) = CompositionLocalProvider(LocalDesignSurface provides null, content = content)

/** The panel open for the task of [viewModel], whose [comments] are made once they open. */
@Composable
internal fun openedTaskPanel(
    state: TaskPanelsState,
    viewModel: TaskViewModel,
    comments: @Composable () -> CommentsViewModel,
    actions: TaskActions,
    today: LocalDate?,
    zone: TimeZone,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    onDeleted: (Task) -> Unit = {},
    onAllClosed: () -> Unit = {},
    itemActionRouter: ItemActionRouter = koinInject(),
    clock: Clock = Clock.System,
): DockPanel? {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val marking by actions.marking.collectAsStateWithLifecycle()
    val deciding by actions.deciding.collectAsStateWithLifecycle()
    // Found gone as it loads again, it keeps what was loaded: that is no longer the member's to act on.
    val gone = uiState.task.isNotFound() && uiState.pending != TaskAction.Delete
    val task = (uiState.task as? LoadState.Content)?.data?.takeUnless { gone }
    val itemActions = task?.let { rememberTaskItemActions(it, navigator, snackbar, itemActionRouter) }
    OldDesign { itemActions?.OpenSheet() }
    LaunchedEffect(uiState.failure) { uiState.failure?.let { snackbar.show(getString(actionErrorText(it))) } }

    fun close() {
        state.closeTask()
        onAllClosed()
    }
    val currentOnDeleted by rememberUpdatedState {
        (uiState.task as? LoadState.Content)?.data?.let(onDeleted)
        close()
    }
    LaunchedEffect(viewModel) { viewModel.deleted.collect { currentOnDeleted() } }

    val panelActions =
        TaskPanelActions(
            onClose = ::close,
            onMarkDone = {
                actions.markDone(it)
                close()
            },
            onUndoDone = actions::undoDone,
            onApprove = {
                actions.approve(it)
                close()
            },
            onEdit = { state.startForm(TaskFormRequest.Edit(it)) },
            onShare = viewModel::onShare,
            onTickStep = viewModel::onTickStep,
            onRefresh = viewModel::refresh,
            onOpen = { state.over = it },
        )
    val shown = ShownTask(uiState, today, zone, waits = viewModel.taskId in marking || viewModel.taskId in deciding)
    val back = { state.over = null }
    val over = state.over
    if (task == null || over == null) {
        return taskDetailsPanel(viewModel.taskId, shown, gone, hasOptions(task, uiState.viewer, itemActions), panelActions)
    }
    return when (over) {
        TaskSubPanel.Options -> {
            taskOptionsPanel(task, shown, itemActions, panelActions, onClose = back)
        }

        TaskSubPanel.Delete -> {
            taskDeletePanel(
                task = task,
                busy = uiState.pending == TaskAction.Delete,
                onDelete = { viewModel.onDelete(task, it) },
                onClose = { state.over = TaskSubPanel.Options },
            )
        }

        TaskSubPanel.SendBack -> {
            sendBackPanel(
                task = task,
                uiState = uiState,
                onSend = { reason -> actions.sendBack(task, reason) },
                onSent = ::close,
                onClose = back,
            )
        }

        TaskSubPanel.Comments -> {
            commentsPanel(name = task.title, viewModel = comments(), snackbar = snackbar, onClose = back, timeZone = zone, clock = clock)
        }
    }
}

/** The actions other modules offer on [task], under its title; none on a private task. */
@Composable
private fun rememberTaskItemActions(
    task: Task,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter,
): ItemActions =
    rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.TASKS, task.id), task.title),
        private = task.private,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )
