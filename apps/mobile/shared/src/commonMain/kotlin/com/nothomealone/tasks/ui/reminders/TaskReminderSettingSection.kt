package com.nothomealone.tasks.ui.reminders

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_timer
import com.nothomealone.resources.tasks_reminder_setting_at_due_time
import com.nothomealone.resources.tasks_reminder_setting_day_time
import com.nothomealone.resources.tasks_reminder_setting_days
import com.nothomealone.resources.tasks_reminder_setting_hours
import com.nothomealone.resources.tasks_reminder_setting_load_failed
import com.nothomealone.resources.tasks_reminder_setting_minutes
import com.nothomealone.resources.tasks_reminder_setting_minutes_before
import com.nothomealone.resources.tasks_reminder_setting_save_failed
import com.nothomealone.resources.tasks_reminder_setting_time_zone
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SheetHint
import com.nothomealone.settings.notifications.LocalNotificationSettingsSnackbar
import com.nothomealone.tasks.data.REMINDER_MINUTES_BEFORE_CHOICES
import com.nothomealone.tasks.data.TaskReminderSetting
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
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
    override fun Content() = TaskReminderSettingSection(viewModel())
}

/** [TaskReminderSettingSection] on [viewModel], its notices on the screen's snackbar. */
@Composable
internal fun TaskReminderSettingSection(viewModel: TaskReminderSettingViewModel) {
    val setting by viewModel.setting.collectAsStateWithLifecycle()
    val snackbar = LocalNotificationSettingsSnackbar.current
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    TaskReminderSettingNotice.SaveFailed -> Res.string.tasks_reminder_setting_save_failed
                }
            launch { snackbar?.show(getString(text)) }
        }
    }
    TaskReminderSettingSection(
        setting = setting,
        onDayTimeChange = viewModel::onDayTimeChange,
        onMinutesBeforeChange = viewModel::onMinutesBeforeChange,
    )
}

/**
 * The reminder setting as rows of the Tasks group (design 5.2, tasks 0012): the time a task with only a date
 * reminds on its due day, which opens the time picker, and how long before its due moment a timed task
 * reminds, which opens a sheet of the choices. Each change saves at once, as the switches below do, where
 * the web has a Save button. Nothing shows while it loads, as on the web, so the types don't jump.
 */
@Composable
internal fun TaskReminderSettingSection(
    setting: LoadState<TaskReminderSetting>,
    onDayTimeChange: (LocalTime) -> Unit,
    onMinutesBeforeChange: (Int) -> Unit,
) {
    when (setting) {
        LoadState.Loading -> Unit
        is LoadState.Error -> LoadFailed()
        is LoadState.Content -> ReminderRows(setting.data, onDayTimeChange, onMinutesBeforeChange)
    }
}

@Composable
private fun LoadFailed() {
    Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4)) {
        Alert(
            text = stringResource(Res.string.tasks_reminder_setting_load_failed),
            variant = AlertVariant.Danger,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun ReminderRows(
    setting: TaskReminderSetting,
    onDayTimeChange: (LocalTime) -> Unit,
    onMinutesBeforeChange: (Int) -> Unit,
) {
    val picker = rememberDateTimePicker()
    val currentOnDayTimeChange by rememberUpdatedState(onDayTimeChange)
    val sheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    val minutesBeforeTitle = stringResource(Res.string.tasks_reminder_setting_minutes_before)
    ListRow(
        title = stringResource(Res.string.tasks_reminder_setting_day_time),
        supportingText = clockText(setting.dayTime),
        leading = { Icon(icon = Res.drawable.ic_clock, contentDescription = null) },
        trailing = { ListRowChevron() },
        onClick = { picker.pickTime(setting.dayTime) { if (it != setting.dayTime) currentOnDayTimeChange(it) } },
    )
    RowDivider()
    ListRow(
        title = minutesBeforeTitle,
        supportingText = minutesBeforeLabel(setting.minutesBefore),
        leading = { Icon(icon = Res.drawable.ic_timer, contentDescription = null) },
        trailing = { ListRowChevron() },
        onClick = { scope.launch { sheet.expand() } },
    )
    BottomSheet(state = sheet, onDismiss = {}, title = minutesBeforeTitle) {
        ChoiceList(
            choices = REMINDER_MINUTES_BEFORE_CHOICES.map { Choice(it, minutesBeforeLabel(it)) },
            selected = setting.minutesBefore,
            onChoose = { chosen ->
                if (chosen != setting.minutesBefore) onMinutesBeforeChange(chosen)
                scope.launch { sheet.hide() }
            },
        )
        SheetHint(stringResource(Res.string.tasks_reminder_setting_time_zone))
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
