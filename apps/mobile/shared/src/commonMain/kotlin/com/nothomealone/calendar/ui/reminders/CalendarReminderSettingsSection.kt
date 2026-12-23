package com.nothomealone.calendar.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.NotificationSettingsPart
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.calendar_reminders_mine_save_failed
import com.nothomealone.resources.calendar_reminders_settings_load_failed
import com.nothomealone.resources.calendar_reminders_settings_time_zone
import com.nothomealone.ui.components.FoundSetting
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource

/**
 * The calendar's own section in Settings › Notifications, at the top of its group: the member's default
 * reminders, through [CalendarReminderSettingsViewModel], its failed saves told on the screen's snackbar. The
 * calendar's Koin module passes [viewModel], `{ koinViewModel() }`, where it defines the ViewModel, as the Koin
 * compiler plugin checks each `koinViewModel()` against the definitions.
 */
class CalendarNotificationSettings(
    private val viewModel: @Composable () -> CalendarReminderSettingsViewModel,
) : NotificationSettingsSection {
    @Composable
    override fun part(snackbar: SnackbarHostState): NotificationSettingsPart = calendarReminderSettings(viewModel(), snackbar)
}

/** [calendarReminderSettings] on [viewModel], its notices on [snackbar]. */
@Composable
internal fun calendarReminderSettings(
    viewModel: CalendarReminderSettingsViewModel,
    snackbar: SnackbarHostState,
): NotificationSettingsPart {
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    CalendarReminderSettingsNotice.SaveFailed -> Res.string.calendar_reminders_mine_save_failed
                }
            launch { snackbar.show(getString(text)) }
        }
    }
    return calendarReminderSettings(
        settings = settings,
        actions =
            CalendarReminderSettingsActions(
                onTimedChange = viewModel::onTimedChange,
                onAllDayChange = viewModel::onAllDayChange,
                onBirthdaysChange = viewModel::onBirthdaysChange,
            ),
    )
}

/** What the default reminders' rows do; each change saves at once. */
class CalendarReminderSettingsActions(
    val onTimedChange: (ReminderChoice.Timed?) -> Unit = {},
    val onAllDayChange: (ReminderChoice.Day?) -> Unit = {},
    val onBirthdaysChange: (ReminderChoice.Day?) -> Unit = {},
)

/**
 * The default reminders as rows of the Calendar group (calendar 0011), each opening the panel it has on their own screen.
 * Nothing shows while they load, as on the web, so the types don't jump.
 */
@Composable
internal fun calendarReminderSettings(
    settings: LoadState<CalendarReminderSettings>,
    actions: CalendarReminderSettingsActions,
): NotificationSettingsPart {
    var open by rememberSaveable { mutableStateOf<DefaultReminder?>(null) }
    return when (settings) {
        LoadState.Loading -> {
            NotificationSettingsPart()
        }

        is LoadState.Error -> {
            NotificationSettingsPart { ScreenHint(stringResource(Res.string.calendar_reminders_settings_load_failed)) }
        }

        is LoadState.Content -> {
            NotificationSettingsPart(
                settings =
                    DefaultReminder.entries.map { reminder ->
                        FoundSetting(
                            text = stringResource(reminder.rowTitle),
                            icon = reminder.icon,
                            value = reminderSettingText(settings.data.of(reminder)),
                            where = stringResource(Res.string.calendar_name),
                            onOpen = { open = reminder },
                        )
                    },
                panel =
                    open?.let {
                        defaultReminderPanel(
                            reminder = it,
                            title = stringResource(it.rowTitle),
                            settings = settings.data,
                            actions = actions,
                            onClose = { open = null },
                            timeHint = stringResource(Res.string.calendar_reminders_settings_time_zone),
                        )
                    },
            )
        }
    }
}
