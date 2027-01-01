package com.nothomealone.tasks.ui.task

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.MadeThroughRows
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_comments_title
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_flag
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_message_square
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_repeat
import com.nothomealone.resources.ic_share_2
import com.nothomealone.resources.ic_tag
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.tasks_form_edit_title
import com.nothomealone.resources.tasks_form_steps
import com.nothomealone.resources.tasks_row_no_date
import com.nothomealone.resources.tasks_task_approve
import com.nothomealone.resources.tasks_task_category
import com.nothomealone.resources.tasks_task_close
import com.nothomealone.resources.tasks_task_delete_confirm
import com.nothomealone.resources.tasks_task_mobile_approve_hint
import com.nothomealone.resources.tasks_task_mobile_done_by_when
import com.nothomealone.resources.tasks_task_mobile_done_by_you_when
import com.nothomealone.resources.tasks_task_mobile_done_hint
import com.nothomealone.resources.tasks_task_mobile_done_hint_you
import com.nothomealone.resources.tasks_task_mobile_given_to_name
import com.nothomealone.resources.tasks_task_mobile_given_to_you
import com.nothomealone.resources.tasks_task_mobile_gone
import com.nothomealone.resources.tasks_task_mobile_mark_done
import com.nothomealone.resources.tasks_task_mobile_not_loaded
import com.nothomealone.resources.tasks_task_mobile_only_you
import com.nothomealone.resources.tasks_task_mobile_overdue_since
import com.nothomealone.resources.tasks_task_mobile_steps
import com.nothomealone.resources.tasks_task_mobile_undo_done
import com.nothomealone.resources.tasks_task_not_found
import com.nothomealone.resources.tasks_task_points
import com.nothomealone.resources.tasks_task_send_back
import com.nothomealone.resources.tasks_task_sent_back
import com.nothomealone.resources.tasks_task_share
import com.nothomealone.resources.tasks_task_waiting_for_parent
import com.nothomealone.resources.tasks_task_waiting_for_you
import com.nothomealone.resources.tasks_today_mobile_anyone
import com.nothomealone.resources.tasks_today_mobile_label
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.states.loadErrorReason
import com.nothomealone.tasks.data.ChecklistStep
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.data.dueGroupOf
import com.nothomealone.tasks.ui.AssigneeMark
import com.nothomealone.tasks.ui.categoryName
import com.nothomealone.tasks.ui.memberName
import com.nothomealone.tasks.ui.priorityName
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** What the task's panel leads to. */
internal class TaskPanelActions(
    val onClose: () -> Unit = {},
    val onMarkDone: (Task) -> Unit = {},
    val onUndoDone: (Task) -> Unit = {},
    val onApprove: (Task) -> Unit = {},
    val onEdit: (Task) -> Unit = {},
    val onShare: (Task) -> Unit = {},
    val onTickStep: (stepId: String, ticked: Boolean) -> Unit = { _, _ -> },
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (TaskSubPanel) -> Unit = {},
)

/** The task as its panels show it. */
internal class ShownTask(
    val uiState: TaskUiState,
    /** Today in the family's [zone]; null until the clock is read. */
    val today: LocalDate?,
    val zone: TimeZone,
    /** The server hasn't answered its last tick or decision, so its button waits. */
    val waits: Boolean = false,
)

/**
 * The task itself: its title over when it is due or who did it, with whose it is, then what else is known
 * of it and its steps. The wide button finishes it, approves it or opens it again, as the member may, with Comments at
 * the right; when they may do neither, Comments are the wide button. The dots are there while it [hasOptions].
 */
@Composable
internal fun taskDetailsPanel(
    taskId: String,
    shown: ShownTask,
    gone: Boolean,
    hasOptions: Boolean,
    actions: TaskPanelActions,
): DockPanel {
    val key = "task-$taskId"
    val loaded = shown.uiState.task
    val task = (loaded as? LoadState.Content)?.data
    return when {
        gone -> {
            messagePanel(
                key = key,
                title = stringResource(Res.string.tasks_task_mobile_gone),
                text = stringResource(Res.string.tasks_task_not_found),
                onClose = actions.onClose,
            ) { DockButtonRow(text = stringResource(Res.string.tasks_task_close), onClick = actions.onClose) }
        }

        loaded is LoadState.Error -> {
            messagePanel(
                key = key,
                title = stringResource(Res.string.tasks_task_mobile_not_loaded),
                text = stringResource(loadErrorReason(loaded.cause)),
                onClose = actions.onClose,
            ) { TryAgainRow(actions.onRefresh) }
        }

        task == null || shown.today == null -> {
            DockPanel(
                key = key,
                title = stringResource(Res.string.tasks_today_mobile_label),
                onClose = actions.onClose,
                row = {
                    DockButtonRow(
                        text = stringResource(Res.string.common_comments_title),
                        icon = Res.drawable.ic_message_square,
                        onClick = {},
                        enabled = false,
                        main = false,
                    )
                },
            ) { PartLoading() }
        }

        else -> {
            DockPanel(
                key = key,
                title = task.title,
                onClose = actions.onClose,
                row = {
                    TaskRow(
                        task = task,
                        shown = shown,
                        actions = actions,
                        onOptions = if (hasOptions) ({ actions.onOpen(TaskSubPanel.Options) }) else null,
                    )
                },
            ) { TaskDetails(task, shown, shown.today, actions) }
        }
    }
}

/** Why there is no task to show, and what can be done about it in the dock's [row]. */
private fun messagePanel(
    key: Any,
    title: String,
    text: String,
    onClose: () -> Unit,
    row: @Composable () -> Unit,
): DockPanel =
    DockPanel(key = key, title = title, onClose = onClose, row = row) {
        PanelTitle(title)
        PanelText(text)
    }

/** The dock's row under the task and its options, which leave [onOptions] out so the cross goes back, and [sendsBack] too. */
@Composable
private fun TaskRow(
    task: Task,
    shown: ShownTask,
    actions: TaskPanelActions,
    onOptions: (() -> Unit)? = null,
    sendsBack: Boolean = true,
) {
    val viewer = shown.uiState.viewer
    val count = shown.uiState.commentCount ?: 0
    val commentsLabel = stringResource(Res.string.common_comments_title)
    val openComments = { actions.onOpen(TaskSubPanel.Comments) }
    val comments = DockAction(commentsLabel, Res.drawable.ic_message_square, count, onClick = openComments)
    when {
        viewer.mayApprove(task) -> {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_approve),
                icon = Res.drawable.ic_check,
                onClick = { actions.onApprove(task) },
                onOptions = onOptions,
                secondary = comments,
                busy = shown.waits,
                choices =
                    if (sendsBack && !shown.waits) {
                        listOf(DockChoice(stringResource(Res.string.tasks_task_send_back)) { actions.onOpen(TaskSubPanel.SendBack) })
                    } else {
                        emptyList()
                    },
                modifier = Modifier.testTag("task-approve"),
            )
        }

        viewer.mayMarkDone(task) -> {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_mobile_mark_done),
                icon = Res.drawable.ic_check,
                onClick = { actions.onMarkDone(task) },
                onOptions = onOptions,
                secondary = comments,
                busy = shown.waits,
                modifier = Modifier.testTag("task-mark-done"),
            )
        }

        viewer.mayUndoDone(task) -> {
            DockButtonRow(
                text = stringResource(Res.string.tasks_task_mobile_undo_done),
                icon = Res.drawable.ic_undo_2,
                onClick = { actions.onUndoDone(task) },
                onOptions = onOptions,
                secondary = comments,
                busy = shown.waits,
                modifier = Modifier.testTag("task-undo-done"),
                main = false,
            )
        }

        else -> {
            DockButtonRow(
                text = if (count > 0) "$commentsLabel · $count" else commentsLabel,
                icon = Res.drawable.ic_message_square,
                onClick = openComments,
                onOptions = onOptions,
                main = false,
            )
        }
    }
}

@Composable
private fun TaskDetails(
    task: Task,
    shown: ShownTask,
    today: LocalDate,
    actions: TaskPanelActions,
) {
    val uiState = shown.uiState
    val viewer = uiState.viewer
    val waiting = task.status == TaskStatus.WaitingForApproval
    PanelTitle(
        title = task.title,
        supporting = statusLine(task, shown, today),
        trailing = task.assigneeId?.let { { AssigneeMark(assigneeId = it, members = uiState.members, size = AvatarSize.Md) } },
    )
    if (waiting) WaitingHint(task, shown, today)
    task.sentBack?.takeIf { task.status == TaskStatus.Open }?.let { sentBack ->
        CalloutRow(title = stringResource(Res.string.tasks_task_sent_back), text = sentBack.reason) {
            Icon(icon = Res.drawable.ic_undo_2, contentDescription = null)
        }
    }
    if (task.description.isNotBlank()) DetailRow(text = task.description, icon = Res.drawable.ic_file_text)
    if (!waiting) GivenTo(task, uiState)
    task.repeat?.let { DetailRow(text = repeatSummaryText(it), icon = Res.drawable.ic_repeat) }
    if (task.private) DetailRow(text = stringResource(Res.string.tasks_task_mobile_only_you), icon = Res.drawable.ic_lock)
    if (task.category != TaskCategory.Other) {
        DetailRow(
            text = stringResource(categoryName(task.category)),
            icon = Res.drawable.ic_tag,
            supporting = stringResource(Res.string.tasks_task_category),
        )
    }
    if (task.priority != TaskPriority.Medium) {
        DetailRow(text = stringResource(priorityName(task.priority)), icon = Res.drawable.ic_flag)
    }
    // No time for the change: the server keeps none for a task.
    MadeThroughRows(task.madeThrough, uiState.members.values, addedAt = momentText(task.createdAt, shown.zone, today))
    if (task.checklist.isNotEmpty()) {
        val ticked = task.checklist.count { it.ticked }
        PanelLabel(
            stringResource(Res.string.tasks_form_steps),
            value = stringResource(Res.string.tasks_task_mobile_steps, ticked.toString(), task.checklist.size.toString()),
        )
        task.checklist.forEach { step -> StepRow(step, mayTick = viewer.mayTickSteps(task), actions.onTickStep) }
    }
}

/** Where the task stands: waiting, who did it, since when it is overdue, or when it is due; then its points while Rewards is on. */
@Composable
private fun statusLine(
    task: Task,
    shown: ShownTask,
    today: LocalDate,
): String {
    val viewer = shown.uiState.viewer
    val state =
        when (task.status) {
            TaskStatus.WaitingForApproval -> {
                stringResource(
                    if (viewer.mayApprove(task)) Res.string.tasks_task_waiting_for_you else Res.string.tasks_task_waiting_for_parent,
                )
            }

            TaskStatus.Done -> {
                val whenDone = task.doneAt?.let { momentText(it, shown.zone, today) }.orEmpty()
                if (task.doneBy == viewer.memberId) {
                    stringResource(Res.string.tasks_task_mobile_done_by_you_when, whenDone)
                } else {
                    stringResource(Res.string.tasks_task_mobile_done_by_when, firstName(task.doneBy, shown.uiState), whenDone)
                }
            }

            TaskStatus.Open -> {
                val due = dueMomentText(task, today)
                when {
                    due == null -> stringResource(Res.string.tasks_row_no_date)
                    dueGroupOf(task.dueDate, today) == DueGroup.Overdue -> stringResource(Res.string.tasks_task_mobile_overdue_since, due)
                    else -> due
                }
            }
        }
    // What approving adds is said right under it.
    val showsPoints = viewer.showsPoints && task.points > 0 && !viewer.mayApprove(task)
    val points = if (showsPoints) pluralStringResource(Res.plurals.tasks_task_points, task.points, task.points.toString()) else null
    return listOfNotNull(state, points).joinToString(" · ")
}

/** Who marked the waiting task done and when, and for a Parent what approving adds. */
@Composable
private fun WaitingHint(
    task: Task,
    shown: ShownTask,
    today: LocalDate,
) {
    val viewer = shown.uiState.viewer
    val doneAt = task.doneAt ?: return
    val whenDone = momentText(doneAt, shown.zone, today)
    val name = firstName(task.doneBy, shown.uiState)
    PanelText(
        when {
            viewer.mayApprove(task) && viewer.showsPoints && task.points > 0 -> {
                pluralStringResource(Res.plurals.tasks_task_mobile_approve_hint, task.points, name, whenDone, task.points.toString())
            }

            task.doneBy == viewer.memberId -> {
                stringResource(Res.string.tasks_task_mobile_done_hint_you, whenDone)
            }

            else -> {
                stringResource(Res.string.tasks_task_mobile_done_hint, name, whenDone)
            }
        },
    )
}

@Composable
private fun GivenTo(
    task: Task,
    uiState: TaskUiState,
) {
    when (task.assigneeId) {
        null -> {
            DetailRow(text = stringResource(Res.string.tasks_today_mobile_anyone), icon = Res.drawable.ic_users)
        }

        uiState.viewer.memberId -> {
            DetailRow(text = stringResource(Res.string.tasks_task_mobile_given_to_you), icon = Res.drawable.ic_user)
        }

        else -> {
            val name = firstName(task.assigneeId, uiState)
            DetailRow(text = stringResource(Res.string.tasks_task_mobile_given_to_name, name), icon = Res.drawable.ic_user)
        }
    }
}

/** What the family calls the member; one no longer in it says so whole. */
@Composable
private fun firstName(
    memberId: String?,
    uiState: TaskUiState,
): String = uiState.members[memberId]?.let { greetingName(it.displayName) } ?: memberName(memberId.orEmpty(), uiState.members)

/** A step, whose circle ticks it on its own while [mayTick]. */
@Composable
private fun StepRow(
    step: ChecklistStep,
    mayTick: Boolean,
    onTick: (stepId: String, ticked: Boolean) -> Unit,
) {
    ScreenRow(
        title = step.text,
        wrap = true,
        emphasis = if (step.ticked) RowEmphasis.Done else RowEmphasis.Plain,
        lead = {
            Checkbox(
                checked = step.ticked,
                onCheckedChange = { onTick(step.id, it) },
                label = step.text,
                shape = CheckboxShape.Round,
                enabled = mayTick,
                showLabel = false,
                modifier = Modifier.testTag("task-step-${step.id}"),
            )
        },
    )
}

/** Whether [taskOptionsPanel] would hold anything. */
internal fun hasOptions(
    task: Task?,
    viewer: TaskViewer,
    itemActions: ItemActions?,
): Boolean {
    if (task == null) return false
    val offered = itemActions?.menuItems.orEmpty().isNotEmpty()
    return viewer.mayEdit || viewer.mayShare(task) || viewer.mayDelete(task) || offered
}

/** What else can be done with the task, each only where the member may; [itemActions] are those other modules offer on it. */
@Composable
internal fun taskOptionsPanel(
    task: Task,
    shown: ShownTask,
    itemActions: ItemActions?,
    actions: TaskPanelActions,
    onClose: () -> Unit,
): DockPanel {
    val viewer = shown.uiState.viewer
    return DockPanel(
        key = "task-options",
        title = task.title,
        onClose = onClose,
        row = { TaskRow(task, shown, actions, sendsBack = false) },
    ) {
        PanelTitle(task.title)
        if (viewer.mayEdit) {
            OptionRow(
                text = stringResource(Res.string.tasks_form_edit_title),
                icon = Res.drawable.ic_pencil,
                onClick = closeThen { actions.onEdit(task) },
                modifier = Modifier.testTag("task-edit"),
            )
        }
        if (viewer.mayShare(task)) {
            OptionRow(
                text = stringResource(Res.string.tasks_task_share),
                icon = Res.drawable.ic_share_2,
                onClick = {
                    onClose()
                    actions.onShare(task)
                },
                enabled = shown.uiState.pending == null,
                modifier = Modifier.testTag("task-share"),
            )
        }
        itemActions?.menuItems.orEmpty().forEach { item ->
            OptionRow(
                text = stringResource(item.label),
                icon = item.icon,
                onClick = closeThen(item.onSelect),
                supporting = item.supportingText?.let { stringResource(it) },
                enabled = item.enabled,
            )
        }
        if (viewer.mayDelete(task)) {
            OptionRow(
                text = stringResource(Res.string.tasks_task_delete_confirm),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { actions.onOpen(TaskSubPanel.Delete) },
                destructive = true,
                modifier = Modifier.testTag("task-delete"),
            )
        }
    }
}
