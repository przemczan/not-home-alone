package com.nothomealone.tasks.ui.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodayCard
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.tasks_list_load_failed
import com.nothomealone.resources.tasks_today_anyone
import com.nothomealone.resources.tasks_today_mobile_title
import com.nothomealone.resources.tasks_today_more
import com.nothomealone.resources.tasks_today_you
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.data.TaskViewer
import com.nothomealone.tasks.ui.AssigneeMark
import com.nothomealone.tasks.ui.TaskNotices
import com.nothomealone.tasks.ui.mayTick
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.tasks.ui.todayCardDue
import com.nothomealone.text.resolve
import com.nothomealone.today.LocalTodaySnackbar
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CardHeader
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.tappable
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Tasks' card on Today (design 3.1): "Due today", the member's tasks due today or overdue, each opening its
 * task's sheet and ticking for real with Undo on Today's snackbar (11.11), at most [TODAY_CARD_SHOWN_TASKS], the
 * rest counted in "N more", which opens Tasks as the header does. With nothing due it has no content, and Today
 * doesn't draw it.
 */
object TasksTodayCard : TodayCard {
    @Composable
    override fun hasContent(): StateFlow<Boolean?> = koinViewModel<TasksTodayViewModel>().hasContent

    @Composable
    override fun Content(navigator: ShellNavigator) {
        val viewModel: TasksTodayViewModel = koinViewModel()
        val uiState by viewModel.uiState.collectAsStateWithLifecycle()
        val snackbar = LocalTodaySnackbar.current ?: rememberSnackbarHostState()
        TaskNotices(actions = viewModel.actions, snackbar = snackbar, members = uiState.members)
        TasksTodayCardContent(
            uiState = uiState,
            onOpenTasks = { navigator.openModule(ModuleKeys.TASKS) },
            onOpenTask = { navigator.openLink("/${ModuleKeys.TASKS}/${it.id}") },
            onTick = { task, done -> if (done) viewModel.actions.markDone(task) else viewModel.actions.undoDone(task) },
            onRetry = viewModel::refresh,
        )
    }
}

/** The card as drawn from [uiState]. */
@Composable
internal fun TasksTodayCardContent(
    uiState: TasksTodayUiState,
    onOpenTasks: () -> Unit,
    onOpenTask: (Task) -> Unit,
    onTick: (Task, Boolean) -> Unit,
    onRetry: suspend () -> Unit,
    modifier: Modifier = Modifier,
) {
    val loaded = uiState.tasks
    Card(modifier = modifier.fillMaxWidth().testTag("today-card-tasks")) {
        CardHeader(
            title = stringResource(Res.string.tasks_today_mobile_title),
            modifier = Modifier.tappable(onOpenTasks),
            action = {
                Icon(
                    icon = Res.drawable.ic_chevron_right,
                    contentDescription = null,
                    size = NhaSpacing.space5,
                    tint = NhaTheme.colors.subtleForeground,
                )
            },
        )
        val today = uiState.today
        when {
            loaded is LoadState.Content && today != null -> {
                DueTasks(loaded.data, today, uiState.members, uiState.viewer, uiState.marking, onOpenTask, onTick, onOpenTasks)
            }

            loaded is LoadState.Error -> {
                LoadFailed(onRetry)
            }

            else -> {
                Skeleton(
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3)
                            .height(NhaSpacing.space12),
                )
            }
        }
    }
}

@Composable
private fun DueTasks(
    tasks: List<Task>,
    today: LocalDate,
    members: Map<String, Member>,
    viewer: TaskViewer,
    marking: Set<String>,
    onOpenTask: (Task) -> Unit,
    onTick: (Task, Boolean) -> Unit,
    onOpenTasks: () -> Unit,
) {
    val shown = tasks.take(TODAY_CARD_SHOWN_TASKS)
    val more = tasks.size - shown.size
    Column(modifier = Modifier.padding(bottom = NhaSpacing.space2)) {
        shown.forEach { task ->
            DueTaskRow(
                task = task,
                today = today,
                members = members,
                mayTick = viewer.mayTick(task, marking),
                onOpen = { onOpenTask(task) },
                onTick = { onTick(task, it) },
            )
        }
        if (more > 0) {
            Row(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .tappable(onOpenTasks)
                        .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3)
                        .testTag("today-tasks-more"),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = pluralStringResource(Res.plurals.tasks_today_more, more, more),
                    style = NhaTheme.typography.label,
                    color = NhaTheme.colors.link,
                    modifier = Modifier.weight(1f),
                )
                ListRowChevron()
            }
        }
    }
}

/** A task on the card: the round tick, the title, when it is due and whose it is, and their avatar or Anyone. */
@Composable
private fun DueTaskRow(
    task: Task,
    today: LocalDate,
    members: Map<String, Member>,
    mayTick: Boolean,
    onOpen: () -> Unit,
    onTick: (Boolean) -> Unit,
) {
    val colors = NhaTheme.colors
    val open = task.status == TaskStatus.Open
    val due = todayCardDue(task, today)
    val whose = stringResource(if (task.assigneeId == null) Res.string.tasks_today_anyone else Res.string.tasks_today_you)
    Row(
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space1).testTag(taskRowTag(task.id)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            checked = !open,
            onCheckedChange = onTick,
            label = task.title,
            shape = CheckboxShape.Round,
            enabled = mayTick,
            showLabel = false,
            modifier = Modifier.testTag("task-tick-${task.id}"),
        )
        Row(
            modifier =
                Modifier
                    .weight(1f)
                    .tappable(onOpen)
                    .padding(start = NhaSpacing.space2, end = NhaSpacing.space4, top = NhaSpacing.space2, bottom = NhaSpacing.space2),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                Text(
                    text = task.title,
                    style = NhaTheme.typography.body,
                    color = if (open) colors.foreground else colors.subtleForeground,
                    textDecoration = if (open) null else TextDecoration.LineThrough,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = "${due.text.resolve()} · $whose",
                    style = NhaTheme.typography.bodySm,
                    color = if (due.overdue && open) colors.destructiveText else colors.mutedForeground,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            AssigneeMark(assigneeId = task.assigneeId, members = members, size = AvatarSize.Xs)
        }
    }
}

@Composable
private fun LoadFailed(onRetry: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    Alert(
        text = stringResource(Res.string.tasks_list_load_failed),
        variant = AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().padding(start = NhaSpacing.space3, end = NhaSpacing.space3, bottom = NhaSpacing.space3),
        action = {
            Button(
                text = stringResource(Res.string.mobile_states_try_again),
                onClick = { scope.launch { onRetry() } },
                variant = ButtonVariant.Secondary,
            )
        },
    )
}
