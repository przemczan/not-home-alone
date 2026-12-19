package com.nothomealone.tasks.ui.sheet

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_rotate_cw
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.tasks_statuses_done
import com.nothomealone.resources.tasks_statuses_waiting_for_approval
import com.nothomealone.resources.tasks_task_anyone
import com.nothomealone.resources.tasks_task_approve
import com.nothomealone.resources.tasks_task_cancel
import com.nothomealone.resources.tasks_task_checklist
import com.nothomealone.resources.tasks_task_checklist_progress
import com.nothomealone.resources.tasks_task_close
import com.nothomealone.resources.tasks_task_delete
import com.nothomealone.resources.tasks_task_delete_body
import com.nothomealone.resources.tasks_task_delete_confirm
import com.nothomealone.resources.tasks_task_delete_series
import com.nothomealone.resources.tasks_task_delete_series_body
import com.nothomealone.resources.tasks_task_delete_series_title
import com.nothomealone.resources.tasks_task_delete_this
import com.nothomealone.resources.tasks_task_delete_title
import com.nothomealone.resources.tasks_task_due_label
import com.nothomealone.resources.tasks_task_edit
import com.nothomealone.resources.tasks_task_given_to
import com.nothomealone.resources.tasks_task_load_failed
import com.nothomealone.resources.tasks_task_not_found
import com.nothomealone.resources.tasks_task_private
import com.nothomealone.resources.tasks_task_repeat_label
import com.nothomealone.resources.tasks_task_send_back
import com.nothomealone.resources.tasks_task_sent_back
import com.nothomealone.resources.tasks_task_share
import com.nothomealone.resources.tasks_task_undo_done
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionMenuItems
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.states.loadErrorReason
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.DeleteScope
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.AssigneeMark
import com.nothomealone.tasks.ui.PointsBadge
import com.nothomealone.tasks.ui.TaskActions
import com.nothomealone.tasks.ui.actionErrorText
import com.nothomealone.tasks.ui.categoryName
import com.nothomealone.tasks.ui.dueDetailText
import com.nothomealone.tasks.ui.memberName
import com.nothomealone.tasks.ui.priorityName
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 9.2: one task in a sheet over the list, [TaskSheetContent] wired to [viewModel]. It opens as it is
 * composed, and [onDismiss] follows once it closed however it was: Done, a delete, or the task gone. Done and
 * Undo done go through the list's [actions], so their snackbar shows on the list once the sheet is gone. Edit
 * answers the task through [onEdit], for the host to open the form; Comments through [onOpenComments]. A task
 * gone meanwhile, deleted elsewhere or no longer the member's to see, closes the sheet and calls [onGone].
 * A Parent's Approve goes through [actions] too; Send back answers the task through [onSendBack], for the host
 * to ask why. Other modules' actions on the task, such as Send to chat, open their sheets over this one and
 * show their snackbars on it, so the member stays on the task.
 */
@Composable
fun TaskSheet(
    taskId: String,
    actions: TaskActions,
    navigator: ShellNavigator,
    onDismiss: () -> Unit,
    onEdit: (Task) -> Unit,
    onOpenComments: (Task) -> Unit,
    onGone: () -> Unit = {},
    onSendBack: (Task) -> Unit = {},
    viewModel: TaskViewModel = koinViewModel(key = "task-$taskId") { parametersOf(taskId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val state = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    val snackbar = rememberSnackbarHostState()
    val itemActions = (uiState.task as? LoadState.Content)?.data?.let { rememberTaskItemActions(it, navigator, snackbar) }
    LaunchedEffect(state) { state.show() }
    val currentOnGone by rememberUpdatedState(onGone)
    LaunchedEffect(viewModel) {
        viewModel.closed.collect { reason ->
            if (reason == TaskClosed.Gone) currentOnGone()
            state.hide()
        }
    }
    TaskSheetContent(
        state = state,
        uiState = uiState,
        actions =
            TaskSheetActions(
                onDismiss = onDismiss,
                onEdit = onEdit,
                onMarkDone = { task ->
                    actions.markDone(task)
                    scope.launch { state.hide() }
                },
                onUndoDone = actions::undoDone,
                onApprove = { task ->
                    actions.approve(task)
                    scope.launch { state.hide() }
                },
                onSendBack = onSendBack,
                onDelete = viewModel::onDelete,
                onShare = viewModel::onShare,
                onTickStep = viewModel::onTickStep,
                onOpenComments = onOpenComments,
                onRefresh = viewModel::refresh,
            ),
        itemActions = itemActions,
        snackbar = snackbar,
    )
}

/** The actions other modules offer on [task], under its title; none on a private task. */
@Composable
internal fun rememberTaskItemActions(
    task: Task,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    router: ItemActionRouter = koinInject(),
): ItemActions =
    rememberItemActions(
        item = ActionItem(StoredLink(ModuleKeys.TASKS, task.id), task.title),
        private = task.private,
        navigator = navigator,
        snackbar = snackbar,
        router = router,
    )

/** What the task sheet's controls do. */
class TaskSheetActions(
    val onDismiss: () -> Unit = {},
    val onEdit: (Task) -> Unit = {},
    val onMarkDone: (Task) -> Unit = {},
    val onUndoDone: (Task) -> Unit = {},
    val onApprove: (Task) -> Unit = {},
    val onSendBack: (Task) -> Unit = {},
    /** Deletes the task; the scope is null for one that doesn't repeat. */
    val onDelete: (Task, DeleteScope?) -> Unit = { _, _ -> },
    val onShare: (Task) -> Unit = {},
    val onTickStep: (stepId: String, ticked: Boolean) -> Unit = { _, _ -> },
    val onOpenComments: (Task) -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
)

/**
 * The task as drawn from [uiState], in the sheet [state] moves: its title; its category, priority, points while
 * Rewards is on, Private and Waiting for approval, with the overflow holding Share with the family, the
 * [itemActions] other modules offer (such as Send to chat) and Delete, each as allowed; then why a Parent last
 * sent it back, whom it is given to, when it is due, how it repeats, its description, its checklist with how many
 * steps are ticked, and its comments. Edit, and Done or Undo done, sit at the foot, each as allowed; a task waiting
 * for a Parent's approval has Send back and Approve there instead of Done or Undo done. Delete asks first, of a
 * repeating task whether this one only or the whole series (design 11.12). [snackbar]'s snackbars show over the
 * sheet's foot.
 */
@Composable
internal fun TaskSheetContent(
    state: BottomSheetState,
    uiState: TaskUiState,
    actions: TaskSheetActions,
    itemActions: ItemActions? = null,
    snackbar: SnackbarHostState? = null,
) {
    val task = (uiState.task as? LoadState.Content)?.data
    val viewer = uiState.viewer
    var confirmingDelete by remember { mutableStateOf(false) }
    val footer: (@Composable () -> Unit)? =
        if (task != null && hasFooter(task, viewer)) {
            { TaskFooter(task = task, viewer = viewer, actions = actions) }
        } else {
            null
        }
    BottomSheet(
        state = state,
        onDismiss = actions.onDismiss,
        title = task?.title,
        footer = footer,
        snackbar = snackbar,
        modifier = Modifier.testTag("task-sheet"),
    ) {
        when (val loaded = uiState.task) {
            LoadState.Loading -> {
                TaskSkeleton()
            }

            is LoadState.Error -> {
                TaskLoadError(cause = loaded.cause, state = state, onRetry = actions.onRefresh)
            }

            is LoadState.Content -> {
                TaskDetails(
                    task = loaded.data,
                    uiState = uiState,
                    actions = actions,
                    itemActions = itemActions,
                    onDelete = { confirmingDelete = true },
                )
            }
        }
    }
    itemActions?.OpenSheet()
    if (task != null) {
        TaskDeleteDialog(
            visible = confirmingDelete,
            task = task,
            busy = uiState.pending == TaskAction.Delete,
            onDelete = { scope ->
                confirmingDelete = false
                actions.onDelete(task, scope)
            },
            onDismiss = { confirmingDelete = false },
        )
    }
}

private fun hasFooter(
    task: Task,
    viewer: TaskViewer,
): Boolean = viewer.mayEdit || viewer.mayMarkDone(task) || viewer.mayUndoDone(task) || viewer.mayApprove(task)

@Composable
private fun TaskDetails(
    task: Task,
    uiState: TaskUiState,
    actions: TaskSheetActions,
    itemActions: ItemActions?,
    onDelete: () -> Unit,
) {
    TaskBadges(task = task, uiState = uiState, itemActions = itemActions, onShare = { actions.onShare(task) }, onDelete = onDelete)
    val failure = uiState.failure
    if (failure != null) {
        Alert(
            text = stringResource(actionErrorText(failure)),
            variant = AlertVariant.Danger,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
    }
    val sentBack = task.sentBack
    if (task.status == TaskStatus.Open && sentBack != null) {
        Alert(
            title = stringResource(Res.string.tasks_task_sent_back),
            text = sentBack.reason,
            variant = AlertVariant.Warning,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
    }
    ListRow(
        title = task.assigneeId?.let { memberName(it, uiState.members) } ?: stringResource(Res.string.tasks_task_anyone),
        supportingText = stringResource(Res.string.tasks_task_given_to),
        leading = { AssigneeMark(assigneeId = task.assigneeId, members = uiState.members, size = AvatarSize.Sm) },
    )
    dueDetailText(task)?.let { due ->
        ListRow(
            title = due.resolve(),
            supportingText = stringResource(Res.string.tasks_task_due_label),
            leading = { RowIcon(Res.drawable.ic_clock) },
        )
    }
    task.repeat?.let { repeat ->
        ListRow(
            title = repeatSummaryText(repeat),
            supportingText = stringResource(Res.string.tasks_task_repeat_label),
            leading = { RowIcon(Res.drawable.ic_repeat) },
        )
    }
    if (task.description.isNotBlank()) {
        Text(
            text = task.description,
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
    }
    if (task.checklist.isNotEmpty()) {
        Checklist(task = task, mayTick = uiState.viewer.mayTickSteps(task), onTickStep = actions.onTickStep)
    }
    ListRow(
        title = stringResource(Res.string.common_comments_title),
        leading = { RowIcon(Res.drawable.ic_message_circle) },
        meta = uiState.commentCount?.toString(),
        trailing = { ListRowChevron() },
        onClick = { actions.onOpenComments(task) },
        modifier = Modifier.testTag("task-comments"),
    )
}

/**
 * The category, the priority, the points while Rewards is on, Private for its owner and Waiting for approval, then
 * the overflow while it holds an action.
 */
@Composable
private fun TaskBadges(
    task: Task,
    uiState: TaskUiState,
    itemActions: ItemActions?,
    onShare: () -> Unit,
    onDelete: () -> Unit,
) {
    val viewer = uiState.viewer
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space5, end = NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FlowRow(
            modifier = Modifier.weight(1f).padding(vertical = NhaSpacing.space1),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
            Badge(text = stringResource(categoryName(task.category)))
            Badge(
                text = stringResource(priorityName(task.priority)),
                tone = if (task.priority == TaskPriority.High) BadgeTone.Danger else BadgeTone.Neutral,
            )
            if (viewer.showsPoints && task.points > 0) PointsBadge(taskId = task.id, points = task.points, accent = true)
            if (task.private) Badge(text = stringResource(Res.string.tasks_task_private), icon = Res.drawable.ic_lock)
            if (task.status == TaskStatus.WaitingForApproval) {
                Badge(text = stringResource(Res.string.tasks_statuses_waiting_for_approval), tone = BadgeTone.Warning)
            }
        }
        val mayShare = viewer.mayShare(task)
        val mayDelete = viewer.mayDelete(task)
        val offered = itemActions?.takeIf { it.menuItems.isNotEmpty() }
        if (mayShare || offered != null || mayDelete) {
            var expanded by remember { mutableStateOf(false) }
            OverflowMenu(expanded = expanded, onExpandedChange = { expanded = it }, modifier = Modifier.testTag("task-more")) {
                if (mayShare) {
                    MenuItem(
                        text = stringResource(Res.string.tasks_task_share),
                        icon = Res.drawable.ic_share_2,
                        enabled = uiState.pending == null,
                        onClick = {
                            expanded = false
                            onShare()
                        },
                        modifier = Modifier.testTag("task-share"),
                    )
                }
                if (offered != null) ItemActionMenuItems(offered, onPick = { expanded = false })
                if (mayDelete) {
                    MenuItem(
                        text = stringResource(Res.string.tasks_task_delete),
                        icon = Res.drawable.ic_trash_2,
                        destructive = true,
                        onClick = {
                            expanded = false
                            onDelete()
                        },
                        modifier = Modifier.testTag("task-delete"),
                    )
                }
            }
        } else {
            // The overflow's height, so the badges sit alike with or without it.
            Spacer(modifier = Modifier.height(NhaSpacing.space12))
        }
    }
}

/** "Checklist" with how many steps are ticked, then each step, which ticks on its own while [mayTick]. */
@Composable
private fun Checklist(
    task: Task,
    mayTick: Boolean,
    onTickStep: (String, Boolean) -> Unit,
) {
    val ticked = task.checklist.count { it.ticked }
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space5, end = NhaSpacing.space5, top = NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(Res.string.tasks_task_checklist),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        Text(
            text = stringResource(Res.string.tasks_task_checklist_progress, ticked.toString(), task.checklist.size.toString()),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
    Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space3)) {
        task.checklist.forEach { step -> ChecklistStepRow(step = step, mayTick = mayTick, onTick = { onTickStep(step.id, it) }) }
    }
}

@Composable
private fun ChecklistStepRow(
    step: ChecklistStep,
    mayTick: Boolean,
    onTick: (Boolean) -> Unit,
) {
    val colors = NhaTheme.colors
    Row(modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space12), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(
            checked = step.ticked,
            onCheckedChange = onTick,
            label = step.text,
            enabled = mayTick,
            showLabel = false,
            modifier = Modifier.testTag("task-step-${step.id}"),
        )
        Text(
            text = step.text,
            style = NhaTheme.typography.body,
            color = if (step.ticked) colors.subtleForeground else colors.foreground,
            textDecoration = if (step.ticked) TextDecoration.LineThrough else null,
            modifier = Modifier.weight(1f).padding(start = NhaSpacing.space1),
        )
    }
}

@Composable
private fun TaskFooter(
    task: Task,
    viewer: TaskViewer,
    actions: TaskSheetActions,
) {
    if (viewer.mayApprove(task)) {
        ApprovalFooter(task = task, mayEdit = viewer.mayEdit, actions = actions)
        return
    }
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (viewer.mayEdit) {
            Button(
                text = stringResource(Res.string.tasks_task_edit),
                onClick = { actions.onEdit(task) },
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_pencil,
                modifier = Modifier.testTag("task-edit"),
            )
        }
        when {
            viewer.mayMarkDone(task) -> {
                Button(
                    text = stringResource(Res.string.tasks_statuses_done),
                    onClick = { actions.onMarkDone(task) },
                    leadingIcon = Res.drawable.ic_check,
                    modifier = Modifier.weight(1f).testTag("task-done"),
                )
            }

            viewer.mayUndoDone(task) -> {
                Button(
                    text = stringResource(Res.string.tasks_task_undo_done),
                    onClick = { actions.onUndoDone(task) },
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_undo_2,
                    modifier = Modifier.weight(1f).testTag("task-undo-done"),
                )
            }

            else -> {
                Spacer(modifier = Modifier.weight(1f))
            }
        }
    }
}

/**
 * A waiting task's foot for a Parent: Send back, which asks why, and Approve (design 9.4). With [mayEdit], Edit
 * stays as an icon, as a waiting task's points may still change.
 */
@Composable
private fun ApprovalFooter(
    task: Task,
    mayEdit: Boolean,
    actions: TaskSheetActions,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (mayEdit) {
            IconButton(
                icon = Res.drawable.ic_pencil,
                contentDescription = stringResource(Res.string.tasks_task_edit),
                onClick = { actions.onEdit(task) },
                modifier = Modifier.testTag("task-edit"),
            )
        }
        Button(
            text = stringResource(Res.string.tasks_task_send_back),
            onClick = { actions.onSendBack(task) },
            variant = ButtonVariant.Secondary,
            modifier = Modifier.weight(1f).testTag("task-send-back"),
        )
        Button(
            text = stringResource(Res.string.tasks_task_approve),
            onClick = { actions.onApprove(task) },
            leadingIcon = Res.drawable.ic_check,
            modifier = Modifier.weight(1f).testTag("task-approve"),
        )
    }
}

/**
 * Delete asks first (design 11.12), as the web's DeleteDialog: a task of a series whether this one only or the
 * whole series, every open copy and the repeat; any other task a plain question. [busy] shows the delete working.
 */
@Composable
internal fun TaskDeleteDialog(
    visible: Boolean,
    task: Task,
    busy: Boolean,
    onDelete: (DeleteScope?) -> Unit,
    onDismiss: () -> Unit,
) {
    val series = task.seriesId != null
    val title =
        stringResource(if (series) Res.string.tasks_task_delete_series_title else Res.string.tasks_task_delete_title)
    Dialog(visible = visible, title = title, onDismissRequest = onDismiss, modifier = Modifier.testTag("task-delete-dialog")) {
        Text(
            text = stringResource(if (series) Res.string.tasks_task_delete_series_body else Res.string.tasks_task_delete_body, task.title),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space5),
        )
        DialogButtons {
            Button(text = stringResource(Res.string.tasks_task_cancel), onClick = onDismiss, variant = ButtonVariant.Ghost)
            if (series) {
                Button(
                    text = stringResource(Res.string.tasks_task_delete_this),
                    onClick = { onDelete(DeleteScope.This) },
                    variant = ButtonVariant.DangerGhost,
                    enabled = !busy,
                    modifier = Modifier.testTag("task-delete-this"),
                )
                Button(
                    text = stringResource(Res.string.tasks_task_delete_series),
                    onClick = { onDelete(DeleteScope.Series) },
                    variant = ButtonVariant.Danger,
                    loading = busy,
                    modifier = Modifier.testTag("task-delete-series"),
                )
            } else {
                Button(
                    text = stringResource(Res.string.tasks_task_delete_confirm),
                    onClick = { onDelete(null) },
                    variant = ButtonVariant.Danger,
                    loading = busy,
                    modifier = Modifier.testTag("task-delete-confirm"),
                )
            }
        }
    }
}

/** The task couldn't load, for no reason of its own: why, with "Try again". One gone closes the sheet instead. */
@Composable
private fun TaskLoadError(
    cause: Exception,
    state: BottomSheetState,
    onRetry: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val currentOnRetry by rememberUpdatedState(onRetry)
    var retrying by remember { mutableStateOf(false) }
    val notFound = cause.isNotFound()
    EmptyState(
        icon = if (notFound) Res.drawable.ic_list_checks else Res.drawable.ic_cloud_off,
        title = stringResource(if (notFound) Res.string.tasks_task_not_found else Res.string.tasks_task_load_failed),
        text = if (notFound) "" else stringResource(loadErrorReason(cause)),
        modifier = Modifier.fillMaxWidth().testTag("task-load-error"),
        action = {
            if (notFound) {
                Button(
                    text = stringResource(Res.string.tasks_task_close),
                    onClick = { scope.launch { state.hide() } },
                    variant = ButtonVariant.Secondary,
                )
            } else {
                Button(
                    text = stringResource(Res.string.mobile_states_try_again),
                    onClick = {
                        retrying = true
                        scope.launch {
                            try {
                                currentOnRetry()
                            } finally {
                                retrying = false
                            }
                        }
                    },
                    enabled = !retrying,
                    leadingIcon = Res.drawable.ic_rotate_cw,
                )
            }
        },
    )
}

/** Lines in the shape of the rows, while the task first loads (design 11.1). */
@Composable
private fun TaskSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space3),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADLINE_WIDTH).height(NhaSpacing.space6))
            repeat(SKELETON_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space6))
                    Box(modifier = Modifier.weight(1f)) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3)) }
                }
            }
        }
    }
}

@Composable
private fun RowIcon(icon: DrawableResource) {
    Icon(icon = icon, contentDescription = null)
}

private const val SKELETON_ROWS = 4
private const val HEADLINE_WIDTH = 0.6f
