package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.tasks_list_groups_done
import com.nothomealone.resources.tasks_list_mobile_add
import com.nothomealone.resources.tasks_list_mobile_add_typed
import com.nothomealone.resources.tasks_list_mobile_approve_all
import com.nothomealone.resources.tasks_list_mobile_everyone
import com.nothomealone.resources.tasks_list_mobile_find
import com.nothomealone.resources.tasks_list_mobile_find_done
import com.nothomealone.resources.tasks_list_mobile_find_or_add
import com.nothomealone.resources.tasks_list_mobile_no_match
import com.nothomealone.resources.tasks_list_mobile_offline_field
import com.nothomealone.resources.tasks_list_mobile_rewards
import com.nothomealone.resources.tasks_list_mobile_waiting
import com.nothomealone.resources.tasks_list_mobile_yours
import com.nothomealone.resources.tasks_list_new_task
import com.nothomealone.resources.tasks_list_title
import com.nothomealone.resources.tasks_reminder_setting_mobile_title
import com.nothomealone.resources.tasks_today_mobile_send
import com.nothomealone.tasks.data.TASK_TITLE_MAX_LENGTH
import com.nothomealone.tasks.ui.reminders.TaskReminderSettingViewModel
import com.nothomealone.tasks.ui.reminders.taskRemindersPanel
import com.nothomealone.text.isFoundBy
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Which of the Tasks screen's own panels is open; a task's and the form have theirs. */
@Stable
internal class TasksPanels {
    var open: TasksPanel? by mutableStateOf(null)

    fun close() {
        open = null
    }
}

internal enum class TasksPanel { Options, Reminders }

/** The screen's own panel open, or what the field finds while the member types. */
@Composable
internal fun tasksPanel(
    panels: TasksPanels,
    uiState: TasksUiState,
    find: FindText,
    actions: TasksScreenActions,
    snackbar: SnackbarHostState,
    reminderTime: @Composable () -> String?,
): DockPanel? =
    when (panels.open) {
        TasksPanel.Options -> optionsPanel(panels, uiState, actions, reminderTime)
        TasksPanel.Reminders -> taskRemindersPanel(snackbar = snackbar, onClose = panels::close)
        null -> if (find.open && uiState.loaded is LoadState.Content) foundPanel(find, uiState, actions) else null
    }

/** The time of day a task with only a date reminds the member at; null until loaded. */
@Composable
internal fun reminderDayTime(): String? {
    val setting by koinViewModel<TaskReminderSettingViewModel>().setting.collectAsStateWithLifecycle()
    return (setting as? LoadState.Content)?.data?.let { clockText(it.dayTime) }
}

@Composable
private fun optionsPanel(
    panels: TasksPanels,
    uiState: TasksUiState,
    actions: TasksScreenActions,
    reminderTime: @Composable () -> String?,
): DockPanel {
    val title = stringResource(Res.string.tasks_list_title)
    return DockPanel(key = "tasks-options", title = title, onClose = panels::close) {
        PanelTitle(title)
        val filters =
            listOfNotNull(
                Triple(TasksFilter.Yours, Res.string.tasks_list_mobile_yours, Res.drawable.ic_user),
                Triple(TasksFilter.Everyone, Res.string.tasks_list_mobile_everyone, Res.drawable.ic_users),
                Triple(TasksFilter.Waiting, Res.string.tasks_list_mobile_waiting, Res.drawable.ic_clock).takeIf { uiState.approves },
                Triple(TasksFilter.Done, Res.string.tasks_list_groups_done, Res.drawable.ic_check),
            )
        OptionTiles(
            filters.map { (filter, label, icon) ->
                OptionTile(
                    label = stringResource(label),
                    icon = icon,
                    selected = filter == uiState.filter,
                    count = if (filter == TasksFilter.Waiting) uiState.waiting.size else 0,
                    onClick = closeThen { actions.onFilterChange(filter) },
                )
            },
        )
        val waiting = uiState.waiting
        if (uiState.approves && waiting.size > 1) {
            OptionRow(
                text = stringResource(Res.string.tasks_list_mobile_approve_all),
                icon = Res.drawable.ic_list_checks,
                onClick = closeThen { actions.onApproveAll(waiting) },
                value = waiting.size.toString(),
                modifier = Modifier.testTag("tasks-approve-all"),
            )
        }
        if (uiState.viewer.rewardsOn) {
            OptionRow(
                text = stringResource(Res.string.tasks_list_mobile_rewards),
                icon = Res.drawable.ic_trophy,
                onClick = closeThen(actions.onOpenRewards),
                modifier = Modifier.testTag("tasks-rewards"),
            )
        }
        OptionRow(
            text = stringResource(Res.string.tasks_reminder_setting_mobile_title),
            icon = Res.drawable.ic_bell,
            onClick = closeThen { panels.open = TasksPanel.Reminders },
            value = reminderTime(),
            modifier = Modifier.testTag("tasks-reminders"),
        )
    }
}

/**
 * The open tasks of that name, whoever's they are, then a new one for the member when they may add it; under Done the
 * finished ones loaded, alone.
 */
@Composable
private fun foundPanel(
    find: FindText,
    uiState: TasksUiState,
    actions: TasksScreenActions,
): DockPanel? {
    val today = uiState.today ?: return null
    val text = find.text
    val finished = uiState.filter == TasksFilter.Done
    val mayAdd = uiState.viewer.mayEdit && !finished
    val tasks = if (finished) uiState.doneTasks else uiState.openTasks
    val found = tasks.filter { it.title.isFoundBy(text) }.take(FOUND_SHOWN)
    return DockPanel(
        key = "tasks-found",
        title =
            stringResource(
                when {
                    finished -> Res.string.tasks_list_mobile_find_done
                    mayAdd -> Res.string.tasks_list_mobile_find_or_add
                    else -> Res.string.tasks_list_mobile_find
                },
            ),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        found.forEach { task ->
            FoundTaskRow(task, uiState, today, actions, onOpen = {
                find.clear()
                dock.closeThen { actions.onOpen(task) }
            })
        }
        if (mayAdd) {
            OptionRow(
                text = stringResource(Res.string.tasks_list_mobile_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = {
                    find.clear()
                    actions.onAdd(text)
                },
                modifier = Modifier.testTag("tasks-add-typed"),
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.tasks_list_mobile_no_match))
        }
    }
}

/** The field that finds a task or adds one for the member, with the plus for the form; without edit, and under Done, it only finds. */
@Composable
internal fun TasksDockRow(
    uiState: TasksUiState,
    find: FindText,
    panels: TasksPanels,
    actions: TasksScreenActions,
) {
    val onOptions = { panels.open = TasksPanel.Options }
    if (uiState.loaded is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
        return
    }
    val newTask = DockAction(stringResource(Res.string.tasks_list_new_task)) { actions.onNewTask() }
    if (uiState.filter == TasksFilter.Done) {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = stringResource(Res.string.tasks_list_mobile_find_done),
            onOptions = onOptions,
            fullForm = newTask.takeIf { uiState.viewer.mayEdit && !uiState.offline },
            maxLength = TASK_TITLE_MAX_LENGTH,
        )
        return
    }
    if (!uiState.viewer.mayEdit) {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = stringResource(Res.string.tasks_list_mobile_find),
            onOptions = onOptions,
            maxLength = TASK_TITLE_MAX_LENGTH,
        )
        return
    }
    val none = uiState.open is LoadState.Content && uiState.openTasks.isEmpty()
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder =
            stringResource(
                when {
                    uiState.offline -> Res.string.tasks_list_mobile_offline_field
                    none -> Res.string.tasks_list_mobile_add
                    else -> Res.string.tasks_list_mobile_find_or_add
                },
            ),
        sendLabel = stringResource(Res.string.tasks_today_mobile_send),
        onSend = actions.onAdd,
        onOptions = onOptions,
        fullForm = newTask,
        enabled = !uiState.offline,
        maxLength = TASK_TITLE_MAX_LENGTH,
    )
}
