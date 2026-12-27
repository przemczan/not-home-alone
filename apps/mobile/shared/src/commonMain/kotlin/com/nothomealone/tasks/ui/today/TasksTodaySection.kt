package com.nothomealone.tasks.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.madethrough.madeThroughMark
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.tasks_task_mark_done
import com.nothomealone.resources.tasks_task_undo_done
import com.nothomealone.resources.tasks_today_mobile_all
import com.nothomealone.resources.tasks_today_mobile_anyone
import com.nothomealone.resources.tasks_today_mobile_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.tasks.data.Task
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.ui.TaskNotices
import com.nothomealone.tasks.ui.WellDoneState
import com.nothomealone.tasks.ui.mayTick
import com.nothomealone.tasks.ui.taskRowTag
import com.nothomealone.tasks.ui.todayDueText
import com.nothomealone.tasks.ui.wellDonePanel
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.CheckboxShape
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.RowSwipe
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.sectionRows
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Tasks' part of Today: "To do", the member's tasks due today or overdue, each opening its task and ticking for
 * real with Undo on Today's snackbar. It shows the first five; "All N" opens Tasks for the rest.
 */
object TasksTodaySection : TodaySection {
    override val order: Int = 3

    @Composable
    override fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent = tasksTodayContent(koinViewModel<TasksTodayViewModel>(), navigator, snackbar)
}

/** [TasksTodaySection] over [viewModel]. */
@Composable
internal fun tasksTodayContent(
    viewModel: TasksTodayViewModel,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
): TodaySectionContent {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val wellDone = remember { WellDoneState() }
    TaskNotices(actions = viewModel.actions, snackbar = snackbar, wellDone = wellDone, members = uiState.members)
    val due = (uiState.tasks as? LoadState.Content)?.data.orEmpty()
    val today = uiState.today
    return TodaySectionContent(
        state = uiState.sectionState,
        onRetry = viewModel::refresh,
        rows =
            if (today == null || due.isEmpty()) {
                null
            } else {
                {
                    DueTasks(
                        tasks = due,
                        today = today,
                        uiState = uiState,
                        onOpenTasks = { navigator.openModule(ModuleKeys.TASKS) },
                        onOpenTask = { navigator.openLink("/${ModuleKeys.TASKS}/${it.id}") },
                        onTick = { task, done -> if (done) viewModel.actions.markDone(task) else viewModel.actions.undoDone(task) },
                    )
                }
            },
        panel = wellDonePanel(wellDone, viewModel.actions, uiState.members),
    )
}

@Composable
private fun DueTasks(
    tasks: List<Task>,
    today: LocalDate,
    uiState: TasksTodayUiState,
    onOpenTasks: () -> Unit,
    onOpenTask: (Task) -> Unit,
    onTick: (Task, Boolean) -> Unit,
) {
    SectionTitle(
        title = stringResource(Res.string.tasks_today_mobile_title),
        action = stringResource(Res.string.tasks_today_mobile_all, tasks.size.toString()),
        onAction = onOpenTasks,
        opensScreen = true,
    )
    tasks.sectionRows(expanded = false).forEach { task ->
        key(task.id) {
            DueTaskRow(
                task = task,
                today = today,
                uiState = uiState,
                onOpen = { onOpenTask(task) },
                onTick = { done -> onTick(task, done) },
            )
        }
    }
}

/** A task: its round tick, which a swipe does too, its title, and its time or overdue date and that anyone can do it. */
@Composable
private fun DueTaskRow(
    task: Task,
    today: LocalDate,
    uiState: TasksTodayUiState,
    onOpen: () -> Unit,
    onTick: (Boolean) -> Unit,
) {
    val done = task.status != TaskStatus.Open
    val anyone = if (task.assigneeId == null) stringResource(Res.string.tasks_today_mobile_anyone) else null
    val swipeLabel = stringResource(if (done) Res.string.tasks_task_undo_done else Res.string.tasks_task_mark_done)
    // Kept while the server answers, when a tick does nothing, so the row swiped can still slide back.
    val swipes = uiState.viewer.mayTick(task, marking = emptySet())
    ScreenRow(
        title = task.title,
        supporting = listOfNotNull(todayDueText(task, today)?.resolve(), anyone).joinToString(" · ").ifEmpty { null },
        mark = madeThroughMark(task.madeThrough, uiState.members.values),
        emphasis = if (done) RowEmphasis.Done else RowEmphasis.Plain,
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
        swipe = if (swipes) RowSwipe(swipeLabel, Res.drawable.ic_check) { onTick(!done) } else null,
        onClick = onOpen,
        modifier = Modifier.testTag(taskRowTag(task.id)),
    )
}
