package com.nothomealone.calendar.ui.reminders

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.DAY_REMINDER_DAYS_CHOICES
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.TIMED_REMINDER_MINUTES_CHOICES
import com.nothomealone.calendar.ui.CalendarMessage
import com.nothomealone.calendar.ui.components.reminderChoiceLabel
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.calendar.view.DEFAULT_BIRTHDAY_REMINDER_TIME
import com.nothomealone.calendar.view.DEFAULT_DAY_REMINDER_TIME
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.rememberDateTimePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_mine_save_failed
import com.nothomealone.resources.calendar_reminders_none
import com.nothomealone.resources.calendar_reminders_screen_all_day
import com.nothomealone.resources.calendar_reminders_screen_before
import com.nothomealone.resources.calendar_reminders_screen_birthdays
import com.nothomealone.resources.calendar_reminders_screen_getting
import com.nothomealone.resources.calendar_reminders_screen_hint
import com.nothomealone.resources.calendar_reminders_screen_load_failed
import com.nothomealone.resources.calendar_reminders_screen_row_all_day
import com.nothomealone.resources.calendar_reminders_screen_row_birthdays
import com.nothomealone.resources.calendar_reminders_screen_row_timed
import com.nothomealone.resources.calendar_reminders_screen_status
import com.nothomealone.resources.calendar_reminders_screen_time
import com.nothomealone.resources.calendar_reminders_screen_timed
import com.nothomealone.resources.calendar_reminders_screen_title
import com.nothomealone.resources.calendar_screens_load_failed_text
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_clock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.clockText
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** The member's default reminders, pushed from the calendar's and the birthdays' options: [CalendarRemindersContent] wired to [viewModel]. */
@Composable
fun CalendarRemindersScreen(
    navigator: ShellNavigator,
    viewModel: CalendarReminderSettingsViewModel = koinViewModel(),
) {
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val offline by viewModel.offline.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { launch { snackbar.show(getString(Res.string.calendar_reminders_mine_save_failed)) } }
    }
    CalendarRemindersContent(
        settings = settings,
        offline = offline,
        snackbar = snackbar,
        onBack = navigator::back,
        onRefresh = viewModel::refresh,
        actions =
            CalendarReminderSettingsActions(
                onTimedChange = viewModel::onTimedChange,
                onAllDayChange = viewModel::onAllDayChange,
                onBirthdaysChange = viewModel::onBirthdaysChange,
            ),
    )
}

/** One of the three defaults, as its row and its panel name it, here and, with [rowTitle], among the settings of Notifications. */
internal enum class DefaultReminder(
    val title: StringResource,
    val rowTitle: StringResource,
    val icon: DrawableResource,
) {
    Timed(Res.string.calendar_reminders_screen_timed, Res.string.calendar_reminders_screen_row_timed, Res.drawable.ic_clock),
    AllDay(Res.string.calendar_reminders_screen_all_day, Res.string.calendar_reminders_screen_row_all_day, Res.drawable.ic_calendar),
    Birthdays(Res.string.calendar_reminders_screen_birthdays, Res.string.calendar_reminders_screen_row_birthdays, Res.drawable.ic_cake),
}

internal fun CalendarReminderSettings.of(reminder: DefaultReminder): ReminderChoice? =
    when (reminder) {
        DefaultReminder.Timed -> timed
        DefaultReminder.AllDay -> allDay
        DefaultReminder.Birthdays -> birthdays
    }

/** When the calendar reminds the member unless they set an event's own: a tap on a row picks, which saves at once. */
@Composable
internal fun CalendarRemindersContent(
    settings: LoadState<CalendarReminderSettings>,
    actions: CalendarReminderSettingsActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    offline: Boolean = false,
    onBack: () -> Unit = {},
    onRefresh: suspend () -> Unit = {},
) {
    var open by remember { mutableStateOf<DefaultReminder?>(null) }
    val loaded = (settings as? LoadState.Content)?.data
    ScreenLayout(
        title = stringResource(Res.string.calendar_reminders_screen_title),
        status =
            loadedStatus(settings, offline, TimeZone.currentSystemDefault(), Res.string.calendar_reminders_screen_getting) {
                ScreenStatus(stringResource(Res.string.calendar_reminders_screen_status))
            },
        onBack = onBack,
        dock = { dock ->
            SettingsDock(
                state = dock,
                snackbar = snackbar,
                settings =
                    loaded?.let { shown ->
                        DefaultReminder.entries.map { reminder ->
                            FoundSetting(
                                text = stringResource(reminder.title),
                                icon = reminder.icon,
                                value = reminderSettingText(shown.of(reminder)),
                                onOpen = { open = reminder },
                            )
                        }
                    } ?: emptyList(),
                panel =
                    open?.let { reminder ->
                        loaded?.let {
                            defaultReminderPanel(reminder, stringResource(reminder.title), it, actions, onClose = { open = null })
                        }
                    },
                row = if (settings is LoadState.Error) ({ TryAgainRow(onRefresh) }) else null,
            )
        },
    ) { padding ->
        RefreshableLists(onRefresh = onRefresh) {
            when (settings) {
                LoadState.Loading -> {
                    LoadingRows()
                }

                is LoadState.Error -> {
                    CalendarMessage(
                        icon = Res.drawable.ic_bell,
                        title = stringResource(Res.string.calendar_reminders_screen_load_failed),
                        text = stringResource(Res.string.calendar_screens_load_failed_text),
                        padding = padding,
                    )
                }

                is LoadState.Content -> {
                    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                        SectionTitle(stringResource(Res.string.calendar_reminders_screen_before))
                        DefaultReminder.entries.forEach { reminder ->
                            DetailRow(
                                text = stringResource(reminder.title),
                                icon = reminder.icon,
                                supporting = reminderSettingText(settings.data.of(reminder)),
                                onClick = { open = reminder },
                                modifier = Modifier.testTag("default-reminder-${reminder.name}"),
                            )
                        }
                        ScreenHint(stringResource(Res.string.calendar_reminders_screen_hint))
                    }
                }
            }
        }
    }
}

/** The choices of [reminder]; a pick saves and closes. A [timeHint] says which clock the time of a day's reminder follows. */
@Composable
internal fun defaultReminderPanel(
    reminder: DefaultReminder,
    title: String,
    settings: CalendarReminderSettings,
    actions: CalendarReminderSettingsActions,
    onClose: () -> Unit,
    timeHint: String? = null,
): DockPanel =
    DockPanel(key = "default-reminder-$reminder", title = title, onClose = onClose) {
        PanelTitle(title)
        when (reminder) {
            DefaultReminder.Timed -> {
                Choices(TIMED_REMINDER_MINUTES_CHOICES.map(ReminderChoice::Timed), settings.timed) {
                    actions.onTimedChange(it)
                    onClose()
                }
            }

            DefaultReminder.AllDay -> {
                DayChoices(settings.allDay, DEFAULT_DAY_REMINDER_TIME, actions.onAllDayChange, onClose)
            }

            DefaultReminder.Birthdays -> {
                DayChoices(settings.birthdays, DEFAULT_BIRTHDAY_REMINDER_TIME, actions.onBirthdaysChange, onClose)
            }
        }
        if (timeHint != null && reminder != DefaultReminder.Timed) PanelHint(timeHint)
    }

/** None, then each of [choices]; a pick answers through [onPick]. */
@Composable
private fun <T : ReminderChoice> Choices(
    choices: List<T>,
    picked: T?,
    onPick: (T?) -> Unit,
) {
    PickRow(text = stringResource(Res.string.calendar_reminders_none), picked = picked == null, onPick = { onPick(null) })
    choices.forEach { choice -> PickRow(text = reminderChoiceLabel(choice), picked = choice == picked, onPick = { onPick(choice) }) }
}

/** The days before, then, while it reminds, its time of day, which starts at [startTime] once picked from None. */
@Composable
private fun DayChoices(
    now: ReminderChoice.Day?,
    startTime: LocalTime,
    onChange: (ReminderChoice.Day?) -> Unit,
    onClose: () -> Unit,
) {
    val picker = rememberDateTimePicker()
    Choices(DAY_REMINDER_DAYS_CHOICES.map { ReminderChoice.Day(it, now?.time ?: startTime) }, now) {
        onChange(it)
        onClose()
    }
    if (now != null) {
        OptionRow(
            text = stringResource(Res.string.calendar_reminders_screen_time),
            icon = Res.drawable.ic_clock,
            value = clockText(now.time),
            onClick = { picker.pickTime(now.time) { onChange(now.copy(time = it)) } },
        )
    }
}
