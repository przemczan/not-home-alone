package com.nothomealone.tasks.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.madeThroughMark
import com.nothomealone.repeat.repeatSummaryText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_square_check
import com.nothomealone.resources.tasks_list_empty_all
import com.nothomealone.resources.tasks_list_empty_all_title
import com.nothomealone.resources.tasks_list_empty_completed
import com.nothomealone.resources.tasks_list_empty_completed_title
import com.nothomealone.resources.tasks_list_empty_mine
import com.nothomealone.resources.tasks_list_empty_waiting
import com.nothomealone.resources.tasks_list_empty_waiting_title
import com.nothomealone.resources.tasks_list_mobile_approve_task
import com.nothomealone.resources.tasks_list_mobile_approved_by
import com.nothomealone.resources.tasks_list_mobile_done_by
import com.nothomealone.resources.tasks_list_mobile_done_by_you
import com.nothomealone.resources.tasks_list_mobile_empty_yours
import com.nothomealone.resources.tasks_list_mobile_empty_yours_title
import com.nothomealone.resources.tasks_list_mobile_load_failed
import com.nothomealone.resources.tasks_list_mobile_sent_back
import com.nothomealone.resources.tasks_list_mobile_steps
import com.nothomealone.resources.tasks_list_mobile_waiting_for_approval
import com.nothomealone.resources.tasks_list_mobile_waiting_for_parent
import com.nothomealone.resources.tasks_task_approve
import com.nothomealone.resources.tasks_task_mark_done
import com.nothomealone.resources.tasks_task_mobile_only_you
import com.nothomealone.resources.tasks_task_undo_done
import com.nothomealone.resources.tasks_today_mobile_anyone
import com.nothomealone.states.loadErrorReason
import com.nothomealone.tasks.data.DueGroup
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskList
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.groupByDue
import com.nothomealone.tasks.data.waitingForApproval
import com.nothomealone.tasks.rewards.ui.pointsText
import com.nothomealone.tasks.ui.task.dueMomentText
import com.nothomealone.text.pastDayTitle
import com.nothomealone.text.shortMomentText
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListPaging
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The screen's list, as the filter and its loading have it. */
@Composable
internal fun TasksBody(
    uiState: TasksUiState,
    actions: TasksScreenActions,
    padding: PaddingValues,
) {
    val today = uiState.today
    when (val loaded = uiState.loaded) {
        LoadState.Loading -> {
            ScreenLoading(padding)
        }

        is LoadState.Error -> {
            ScreenMessage(
                icon = Res.drawable.ic_square_check,
                title = stringResource(Res.string.tasks_list_mobile_load_failed),
                text = stringResource(loadErrorReason(loaded.cause)),
                padding = padding,
            )
        }

        is LoadState.Content -> {
            if (today == null) ScreenLoading(padding) else LoadedTasks(loaded.data, uiState, today, actions, padding)
        }
    }
}

@Composable
private fun LoadedTasks(
    list: TaskList,
    uiState: TasksUiState,
    today: LocalDate,
    actions: TasksScreenActions,
    padding: PaddingValues,
) {
    val sections = tasksSections(list, uiState, today)
    if (sections.all { it.rows.isEmpty() }) {
        TasksEmpty(uiState, padding)
        return
    }
    SectionedList(
        sections = sections,
        keyOf = { it.task.id },
        padding = padding,
        // Its rows stand right under the filter's chip, with no title to keep them apart.
        before = if (uiState.filter == TasksFilter.Waiting) ({ Spacer(Modifier.height(NhaSpacing.space3)) }) else null,
        paging =
            if (uiState.filter == TasksFilter.Done) {
                ListPaging(list.hasMore, uiState.loadMore, stringResource(Res.string.tasks_list_mobile_load_failed), actions.onLoadMore)
            } else {
                null
            },
        modifier = Modifier.testTag("tasks-list"),
    ) { ListedTaskRow(it, uiState, today, actions) }
}

/** How a task's row reads. */
private enum class RowKind {
    /** To do, or done just now: when it is due, its steps and its repeat. */
    ToDo,

    /** A Child's own that came back: why. */
    SentBack,

    /** Waiting: who did it and when. */
    Waiting,

    Done,
}

/** A task under its section; [dueShown] where the section doesn't say the day. */
private class ListedTask(
    val task: Task,
    val kind: RowKind,
    val dueShown: Boolean = true,
)

@Composable
private fun tasksSections(
    list: TaskList,
    uiState: TasksUiState,
    today: LocalDate,
): List<RowsSection<ListedTask>> =
    when (uiState.filter) {
        TasksFilter.Yours -> {
            openSections(uiState.yours, if (uiState.approves) uiState.waiting else waitingForApproval(uiState.yours), uiState, today)
        }

        TasksFilter.Everyone -> {
            openSections(list.tasks, uiState.waiting, uiState, today)
        }

        TasksFilter.Waiting -> {
            listOf(RowsSection("waiting", title = null, rows = uiState.waiting.map { ListedTask(it, RowKind.Waiting) }))
        }

        TasksFilter.Done -> {
            list.tasks
                .groupBy { it.doneAt?.toLocalDateTime(uiState.zone)?.date ?: today }
                .map { (day, tasks) ->
                    RowsSection(day.toString(), pastDayTitle(day, today), tasks.map { ListedTask(it, RowKind.Done) })
                }
        }
    }

/**
 * What matters now first: to a Parent what waits for their approval, to a Child what came back. Then by when it is due,
 * with a Child's [waiting] tasks after Today's, as they did their part of those.
 */
@Composable
private fun openSections(
    tasks: List<Task>,
    waiting: List<Task>,
    uiState: TasksUiState,
    today: LocalDate,
): List<RowsSection<ListedTask>> {
    val toDo = tasks.filter { it.status != TaskStatus.WaitingForApproval }
    val showsSentBack = !uiState.approves && uiState.filter == TasksFilter.Yours
    val (sentBack, others) = toDo.partition { showsSentBack && it.status == TaskStatus.Open && it.sentBack != null }
    val waitingTitle =
        if (uiState.approves) {
            Res.string.tasks_list_mobile_waiting_for_approval
        } else {
            Res.string.tasks_list_mobile_waiting_for_parent
        }
    val waitingSection =
        RowsSection(
            key = "waiting",
            title = stringResource(waitingTitle),
            rows = waiting.map { ListedTask(it, RowKind.Waiting) },
            count = waiting.size.takeIf { uiState.approves },
        )
    val byDue =
        groupByDue(others, today).map { (group, grouped) ->
            group to
                RowsSection(
                    key = "group-$group",
                    title = stringResource(dueGroupTitle(group)),
                    rows = grouped.map { ListedTask(it, RowKind.ToDo, dueShown = group != DueGroup.Today) },
                )
        }
    val (untilToday, later) = byDue.partition { (group) -> group <= DueGroup.Today }
    return buildList {
        if (uiState.approves) add(waitingSection)
        add(
            RowsSection(
                "sent-back",
                stringResource(Res.string.tasks_list_mobile_sent_back),
                sentBack.map { ListedTask(it, RowKind.SentBack) },
            ),
        )
        addAll(untilToday.map { it.second })
        if (!uiState.approves) add(waitingSection)
        addAll(later.map { it.second })
    }
}

@Composable
private fun ListedTaskRow(
    listed: ListedTask,
    uiState: TasksUiState,
    today: LocalDate,
    actions: TasksScreenActions,
    tag: String = taskRowTag(listed.task.id),
    onOpen: () -> Unit = { actions.onOpen(listed.task) },
) {
    val task = listed.task
    if (listed.kind == RowKind.Waiting && uiState.approves) {
        ToApproveRow(task, uiState, today, onOpen, onApprove = { actions.onApprove(task) }, tag)
    } else {
        TickedTaskRow(
            task = task,
            line = lineOf(listed, uiState, today),
            uiState = uiState,
            onOpen = onOpen,
            onTick = { done -> actions.onTick(task, done) },
            tag = tag,
        )
    }
}

/** A task found by its name, wherever it stands in the lists. */
@Composable
internal fun FoundTaskRow(
    task: Task,
    uiState: TasksUiState,
    today: LocalDate,
    actions: TasksScreenActions,
    onOpen: () -> Unit,
) {
    val kind =
        when {
            uiState.filter == TasksFilter.Done -> RowKind.Done
            task.status == TaskStatus.WaitingForApproval -> RowKind.Waiting
            else -> RowKind.ToDo
        }
    ListedTaskRow(ListedTask(task, kind), uiState, today, actions, tag = "task-found-${task.id}", onOpen = onOpen)
}

/** A task's row in a list or on Today, for tests. */
fun taskRowTag(taskId: String): String = "task-row-$taskId"

/**
 * What a Child did, for a Parent to look at: who and when, and the points it brings. Its circle approves it, which a
 * swipe does too, and shows ticked until the task leaves the list.
 */
@Composable
private fun ToApproveRow(
    task: Task,
    uiState: TasksUiState,
    today: LocalDate,
    onOpen: () -> Unit,
    onApprove: () -> Unit,
    tag: String,
) {
    val approving = task.id in uiState.deciding
    ScreenRow(
        title = task.title,
        supporting = doneByText(task, uiState, today),
        value = if (uiState.viewer.showsPoints && task.points > 0) pointsText(task.points) else null,
        lead = {
            Checkbox(
                checked = approving,
                onCheckedChange = { onApprove() },
                label = stringResource(Res.string.tasks_list_mobile_approve_task, task.title),
                shape = CheckboxShape.Round,
                enabled = !approving,
                showLabel = false,
                modifier = Modifier.testTag("task-approve-${task.id}"),
            )
        },
        // The line under the title names them.
        trailing = { MemberAvatar(task.doneBy, uiState, AvatarSize.Sm, Modifier.clearAndSetSemantics {}) },
        mark = madeThroughMark(task.madeThrough, uiState.members.values),
        swipe = RowSwipe(stringResource(Res.string.tasks_task_approve), Res.drawable.ic_check, onApprove),
        onClick = onOpen,
        modifier = Modifier.testTag(tag),
    )
}

/** A task with its round tick, which a swipe does too, and whom it is given to at its end, or a Child's points. */
@Composable
private fun TickedTaskRow(
    task: Task,
    line: String?,
    uiState: TasksUiState,
    onOpen: () -> Unit,
    onTick: (Boolean) -> Unit,
    tag: String,
) {
    val done = task.status != TaskStatus.Open
    // Kept while the server answers, when a tick does nothing, so the row swiped can still slide back.
    val swipes = uiState.viewer.mayTick(task, marking = emptySet())
    val swipeLabel = stringResource(if (done) Res.string.tasks_task_undo_done else Res.string.tasks_task_mark_done)
    ScreenRow(
        title = task.title,
        supporting = line,
        value = if (uiState.pointsFirst && task.points > 0) pointsText(task.points) else null,
        emphasis = if (done && uiState.filter != TasksFilter.Done) RowEmphasis.Done else RowEmphasis.Plain,
        lead = {
            Checkbox(
                checked = done,
                onCheckedChange = onTick,
                label = task.title,
                shape = CheckboxShape.Round,
                enabled = uiState.viewer.mayTick(task, uiState.marking),
                showLabel = false,
                modifier = Modifier.testTag("task-tick-${task.id}"),
            )
        },
        trailing = trailingOf(task, uiState),
        mark = madeThroughMark(task.madeThrough, uiState.members.values),
        swipe = if (swipes) RowSwipe(swipeLabel, Res.drawable.ic_check) { onTick(!done) } else null,
        onClick = onOpen,
        modifier = Modifier.testTag(tag),
    )
}

/** The lock of a private task, else whom it is given to; a Child's own tasks need neither beside their points. */
private fun trailingOf(
    task: Task,
    uiState: TasksUiState,
): (@Composable () -> Unit)? =
    when {
        task.private -> (
            {
                Icon(
                    icon = Res.drawable.ic_lock,
                    contentDescription = stringResource(Res.string.tasks_task_mobile_only_you),
                    size = NhaSpacing.space4Point5,
                    tint = NhaTheme.colors.mutedForeground,
                )
            }
        )

        uiState.pointsFirst || task.assigneeId !in uiState.members -> null

        else -> ({ MemberAvatar(task.assigneeId, uiState, AvatarSize.Sm) })
    }

@Composable
private fun MemberAvatar(
    memberId: String?,
    uiState: TasksUiState,
    size: AvatarSize,
    modifier: Modifier = Modifier,
) {
    val member = uiState.members[memberId]
    Avatar(
        name = member?.displayName.orEmpty(),
        color = memberColor(member?.colour),
        size = size,
        photoUrl = member?.avatarUrl,
        modifier = modifier,
    )
}

/** The row's second line; null when there is nothing to add to the title. */
@Composable
private fun lineOf(
    listed: ListedTask,
    uiState: TasksUiState,
    today: LocalDate,
): String? {
    val task = listed.task
    val points = if (uiState.viewer.showsPoints && !uiState.pointsFirst && task.points > 0) pointsText(task.points) else null
    val parts =
        when (listed.kind) {
            RowKind.SentBack -> {
                listOf(task.sentBack?.reason)
            }

            RowKind.Waiting -> {
                listOf(doneByText(task, uiState, today), points)
            }

            RowKind.Done -> {
                listOf(finishedText(task, uiState, today), points)
            }

            RowKind.ToDo -> {
                val open = task.status == TaskStatus.Open
                if (open) toDoParts(listed, today, points) else listOf(finishedText(task, uiState, today))
            }
        }
    return parts.filterNotNull().joinToString(" · ").ifEmpty { null }
}

@Composable
private fun toDoParts(
    listed: ListedTask,
    today: LocalDate,
    points: String?,
): List<String?> {
    val task = listed.task
    return listOf(
        if (listed.dueShown) dueMomentText(task, today) else task.dueTime?.let { clockText(it) },
        if (task.checklist.isEmpty()) {
            null
        } else {
            stringResource(
                Res.string.tasks_list_mobile_steps,
                task.checklist.count { it.ticked }.toString(),
                task.checklist.size.toString(),
            )
        },
        task.repeat?.let { repeatSummaryText(it) },
        points,
        if (task.assigneeId == null) stringResource(Res.string.tasks_today_mobile_anyone) else null,
    )
}

/** "Ola · done Mon 19:10", or the member's own "Done by you, 07:20". */
@Composable
private fun doneByText(
    task: Task,
    uiState: TasksUiState,
    today: LocalDate,
): String? {
    val at = task.doneAt?.let { shortMomentText(it, uiState.zone, today) } ?: return null
    val by = task.doneBy ?: return at
    if (by == uiState.viewer.memberId) return stringResource(Res.string.tasks_list_mobile_done_by_you, at)
    return stringResource(Res.string.tasks_list_mobile_done_by, greetingName(memberName(by, uiState.members)), at)
}

/** Who approved a done task, or when it was done. */
@Composable
private fun finishedText(
    task: Task,
    uiState: TasksUiState,
    today: LocalDate,
): String? {
    val approver = task.approvedBy ?: return task.doneAt?.let { shortMomentText(it, uiState.zone, today) }
    return stringResource(Res.string.tasks_list_mobile_approved_by, greetingName(memberName(approver, uiState.members)))
}

private class EmptyWords(
    val icon: DrawableResource,
    val title: StringResource,
    val text: StringResource,
)

/** A list with no task: what would be here, and for the member's own where to add one while they may. */
@Composable
private fun TasksEmpty(
    uiState: TasksUiState,
    padding: PaddingValues,
) {
    val words =
        when (uiState.filter) {
            TasksFilter.Yours -> {
                EmptyWords(
                    Res.drawable.ic_square_check,
                    Res.string.tasks_list_mobile_empty_yours_title,
                    if (uiState.viewer.mayEdit) Res.string.tasks_list_mobile_empty_yours else Res.string.tasks_list_empty_mine,
                )
            }

            TasksFilter.Everyone -> {
                EmptyWords(Res.drawable.ic_square_check, Res.string.tasks_list_empty_all_title, Res.string.tasks_list_empty_all)
            }

            TasksFilter.Waiting -> {
                EmptyWords(Res.drawable.ic_square_check, Res.string.tasks_list_empty_waiting_title, Res.string.tasks_list_empty_waiting)
            }

            TasksFilter.Done -> {
                EmptyWords(Res.drawable.ic_circle_check, Res.string.tasks_list_empty_completed_title, Res.string.tasks_list_empty_completed)
            }
        }
    ScreenMessage(icon = words.icon, title = stringResource(words.title), text = stringResource(words.text), padding = padding)
}
