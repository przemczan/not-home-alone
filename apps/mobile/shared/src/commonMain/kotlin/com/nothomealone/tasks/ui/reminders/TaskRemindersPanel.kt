package com.nothomealone.tasks.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.tasks_reminder_setting_load_failed
import com.nothomealone.resources.tasks_reminder_setting_mobile_about
import com.nothomealone.resources.tasks_reminder_setting_mobile_row_only_date
import com.nothomealone.resources.tasks_reminder_setting_mobile_row_with_time
import com.nothomealone.resources.tasks_reminder_setting_mobile_save
import com.nothomealone.resources.tasks_reminder_setting_mobile_title
import com.nothomealone.resources.tasks_reminder_setting_save_failed
import com.nothomealone.resources.tasks_reminder_setting_saved
import com.nothomealone.tasks.data.REMINDER_MINUTES_BEFORE_CHOICES
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.clockText
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** As many grey rows as the panel has fields. */
private const val LOADING_FIELDS = 2

/**
 * When the member is reminded of the tasks given to them (tasks 0012), in Tasks' dock: the time of day for a task with
 * only a date, and how long before one with a time. Both save together with the wide button, which closes the panel and
 * says so on [snackbar]; a save that failed keeps it open. Settings › Notifications has the same setting.
 */
@Composable
internal fun taskRemindersPanel(
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    viewModel: TaskReminderSettingViewModel = koinViewModel(),
): DockPanel {
    val setting by viewModel.setting.collectAsStateWithLifecycle()
    val saving by viewModel.saving.collectAsStateWithLifecycle()
    val currentOnClose by rememberUpdatedState(onClose)
    LaunchedEffect(viewModel, snackbar) {
        viewModel.saves.collect { saved ->
            val text = if (saved) Res.string.tasks_reminder_setting_saved else Res.string.tasks_reminder_setting_save_failed
            // On the view model's scope, as this one ends with the panel.
            viewModel.viewModelScope.launch { snackbar.show(getString(text)) }
            if (saved) currentOnClose()
        }
    }
    val loaded = (setting as? LoadState.Content)?.data
    var chosen by remember(loaded) { mutableStateOf(loaded) }
    val title = stringResource(Res.string.tasks_reminder_setting_mobile_title)
    val state = setting
    return DockPanel(
        key = "task-reminders",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = chosen != loaded,
        row = {
            if (state is LoadState.Error) {
                DockTryAgainRow(onClick = viewModel::onTryAgain)
            } else {
                DockButtonRow(
                    text = stringResource(Res.string.tasks_reminder_setting_mobile_save),
                    onClick = { chosen?.let(viewModel::onSave) },
                    enabled = chosen != null,
                    busy = saving,
                    modifier = Modifier.testTag("task-reminders-save"),
                )
            }
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.tasks_reminder_setting_mobile_about))
        when (state) {
            LoadState.Loading -> LoadingRows(rows = LOADING_FIELDS)
            is LoadState.Error -> PanelText(stringResource(Res.string.tasks_reminder_setting_load_failed))
            is LoadState.Content -> ReminderFields(chosen ?: state.data, onChange = { chosen = it })
        }
    }
}

@Composable
private fun ReminderFields(
    chosen: TaskReminderSetting,
    onChange: (TaskReminderSetting) -> Unit,
) {
    val picker = rememberDateTimePicker()
    val current by rememberUpdatedState(chosen)
    ValueRow(
        label = stringResource(Res.string.tasks_reminder_setting_mobile_row_only_date),
        icon = Res.drawable.ic_calendar,
        values = listOf(clockText(chosen.dayTime)),
        onClick = { picker.pickTime(chosen.dayTime) { onChange(current.copy(dayTime = it)) } },
        modifier = Modifier.testTag("task-reminders-day-time"),
    )
    PanelLabel(stringResource(Res.string.tasks_reminder_setting_mobile_row_with_time))
    ChipGroup {
        REMINDER_MINUTES_BEFORE_CHOICES.forEach { minutes ->
            ChoiceChip(
                text = minutesBeforeLabel(minutes),
                selected = minutes == chosen.minutesBefore,
                onSelectedChange = { onChange(chosen.copy(minutesBefore = minutes)) },
                onlyOne = true,
            )
        }
    }
}
