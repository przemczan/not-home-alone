package com.nothomealone.tasks.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.NotificationSettingsPart
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.tasks_name
import com.nothomealone.resources.tasks_reminder_setting_at_due_time
import com.nothomealone.resources.tasks_reminder_setting_days
import com.nothomealone.resources.tasks_reminder_setting_hours
import com.nothomealone.resources.tasks_reminder_setting_load_failed
import com.nothomealone.resources.tasks_reminder_setting_minutes
import com.nothomealone.resources.tasks_reminder_setting_mobile_row_only_date
import com.nothomealone.resources.tasks_reminder_setting_mobile_row_with_time
import com.nothomealone.resources.tasks_reminder_setting_save_failed
import com.nothomealone.resources.tasks_reminder_setting_time_zone
import com.nothomealone.tasks.data.REMINDER_MINUTES_BEFORE_CHOICES
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.clockText
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * Tasks' own section in Settings › Notifications, at the top of its group: the member's reminder setting,
 * through [TaskReminderSettingViewModel], its failed saves told on the screen's snackbar. The tasks' Koin
 * module passes [viewModel], `{ koinViewModel() }`, where it defines the ViewModel, as the Koin compiler
 * plugin checks each `koinViewModel()` against the definitions.
 */
class TasksNotificationSettings(
    private val viewModel: @Composable () -> TaskReminderSettingViewModel,
) : NotificationSettingsSection {
    @Composable
    override fun part(snackbar: SnackbarHostState): NotificationSettingsPart = taskReminderSettings(viewModel(), snackbar)
}

/** [taskReminderSettings] on [viewModel], its notices on [snackbar]. */
@Composable
internal fun taskReminderSettings(
    viewModel: TaskReminderSettingViewModel,
    snackbar: SnackbarHostState,
): NotificationSettingsPart {
    val setting by viewModel.setting.collectAsStateWithLifecycle()
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    TaskReminderSettingNotice.SaveFailed -> Res.string.tasks_reminder_setting_save_failed
                }
            launch { snackbar.show(getString(text)) }
        }
    }
    return taskReminderSettings(
        setting = setting,
        onDayTimeChange = viewModel::onDayTimeChange,
        onMinutesBeforeChange = viewModel::onMinutesBeforeChange,
    )
}

/**
 * The reminder setting as rows of the Tasks group (tasks 0012): the time a task with only a date reminds on its due day,
 * which opens the time picker, and how long before its due moment a timed task reminds, which opens its choices in the
 * dock. Each change saves at once, as the switches there do. Nothing shows while it loads, as on the web, so the types
 * don't jump.
 */
@Composable
internal fun taskReminderSettings(
    setting: LoadState<TaskReminderSetting>,
    onDayTimeChange: (LocalTime) -> Unit,
    onMinutesBeforeChange: (Int) -> Unit,
): NotificationSettingsPart {
    val picker = rememberDateTimePicker()
    var choosing by rememberSaveable { mutableStateOf(false) }
    return when (setting) {
        LoadState.Loading -> {
            NotificationSettingsPart()
        }

        is LoadState.Error -> {
            NotificationSettingsPart { ScreenHint(stringResource(Res.string.tasks_reminder_setting_load_failed)) }
        }

        is LoadState.Content -> {
            val (dayTime, minutesBefore) = setting.data
            val where = stringResource(Res.string.tasks_name)
            NotificationSettingsPart(
                settings =
                    listOf(
                        FoundSetting(
                            text = stringResource(Res.string.tasks_reminder_setting_mobile_row_only_date),
                            icon = Res.drawable.ic_calendar,
                            value = clockText(dayTime),
                            where = where,
                            onOpen = { picker.pickTime(dayTime, onDayTimeChange) },
                        ),
                        FoundSetting(
                            text = stringResource(Res.string.tasks_reminder_setting_mobile_row_with_time),
                            icon = Res.drawable.ic_timer,
                            value = minutesBeforeLabel(minutesBefore),
                            where = where,
                            onOpen = { choosing = true },
                        ),
                    ),
                panel = if (choosing) minutesBeforePanel(minutesBefore, onMinutesBeforeChange, onClose = { choosing = false }) else null,
            )
        }
    }
}

/** How long before a timed task is due it reminds; a pick saves and closes. */
@Composable
private fun minutesBeforePanel(
    now: Int,
    onPick: (Int) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.tasks_reminder_setting_mobile_row_with_time)
    return DockPanel(key = "task-minutes-before", title = title, onClose = onClose) {
        PanelTitle(title)
        REMINDER_MINUTES_BEFORE_CHOICES.forEach { minutes ->
            PickRow(
                text = minutesBeforeLabel(minutes),
                picked = minutes == now,
                onPick = {
                    onPick(minutes)
                    onClose()
                },
            )
        }
        PanelHint(stringResource(Res.string.tasks_reminder_setting_time_zone))
    }
}

/** A choice's words, as the web's: at the due time, or so many minutes, hours or days before. */
@Composable
internal fun minutesBeforeLabel(minutes: Int): String {
    val (words, count) =
        when {
            minutes == 0 -> return stringResource(Res.string.tasks_reminder_setting_at_due_time)
            minutes % MINUTES_PER_DAY == 0 -> Res.plurals.tasks_reminder_setting_days to minutes / MINUTES_PER_DAY
            minutes % MINUTES_PER_HOUR == 0 -> Res.plurals.tasks_reminder_setting_hours to minutes / MINUTES_PER_HOUR
            else -> Res.plurals.tasks_reminder_setting_minutes to minutes
        }
    return pluralStringResource(words, count, count)
}

private const val MINUTES_PER_HOUR = 60
private const val MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR
