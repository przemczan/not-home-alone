package com.nothomealone.calendar.ui.reminders

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.DAY_REMINDER_DAYS_CHOICES
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.data.TIMED_REMINDER_MINUTES_CHOICES
import com.nothomealone.calendar.ui.components.reminderChoiceLabel
import com.nothomealone.calendar.ui.components.reminderSettingText
import com.nothomealone.calendar.view.DEFAULT_BIRTHDAY_REMINDER_TIME
import com.nothomealone.calendar.view.DEFAULT_DAY_REMINDER_TIME
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_reminders_mine_save_failed
import com.nothomealone.resources.calendar_reminders_none
import com.nothomealone.resources.calendar_reminders_settings_all_day
import com.nothomealone.resources.calendar_reminders_settings_all_day_time
import com.nothomealone.resources.calendar_reminders_settings_birthdays
import com.nothomealone.resources.calendar_reminders_settings_birthdays_time
import com.nothomealone.resources.calendar_reminders_settings_load_failed
import com.nothomealone.resources.calendar_reminders_settings_time_zone
import com.nothomealone.resources.calendar_reminders_settings_timed
import com.nothomealone.resources.ic_cake
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_timer
import com.nothomealone.settings.Choice
import com.nothomealone.settings.ChoiceList
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SheetHint
import com.nothomealone.settings.notifications.LocalNotificationSettingsSnackbar
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.TimeField
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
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
    override fun Content() = CalendarReminderSettingsSection(viewModel())
}

/** [CalendarReminderSettingsSection] on [viewModel], its notices on the screen's snackbar. */
@Composable
internal fun CalendarReminderSettingsSection(viewModel: CalendarReminderSettingsViewModel) {
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val snackbar = LocalNotificationSettingsSnackbar.current
    LaunchedEffect(viewModel, snackbar) {
        viewModel.notices.collect { notice ->
            val text =
                when (notice) {
                    CalendarReminderSettingsNotice.SaveFailed -> Res.string.calendar_reminders_mine_save_failed
                }
            launch { snackbar?.show(getString(text)) }
        }
    }
    CalendarReminderSettingsSection(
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
 * The default reminders as rows of the Calendar group (design 5.2, calendar 0011): timed events, all-day events
 * and birthdays, each saying when it reminds, "1 hour before", "1 day before at 18:00" or "None", and opening a
 * sheet of its choices; an all-day or birthday one also has its time there, which opens the time picker. Each
 * change saves at once, as the switches below do, where the web has a Save button. Nothing shows while they load,
 * as on the web, so the types don't jump.
 */
@Composable
internal fun CalendarReminderSettingsSection(
    settings: LoadState<CalendarReminderSettings>,
    actions: CalendarReminderSettingsActions,
) {
    when (settings) {
        LoadState.Loading -> Unit
        is LoadState.Error -> LoadFailed()
        is LoadState.Content -> ReminderRows(settings.data, actions)
    }
}

@Composable
private fun LoadFailed() {
    Box(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4)) {
        Alert(
            text = stringResource(Res.string.calendar_reminders_settings_load_failed),
            variant = AlertVariant.Danger,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

/** One of the three defaults, as its row and its sheet name it. */
private enum class DefaultRow(
    val title: StringResource,
    val icon: DrawableResource,
) {
    Timed(Res.string.calendar_reminders_settings_timed, Res.drawable.ic_timer),
    AllDay(Res.string.calendar_reminders_settings_all_day, Res.drawable.ic_sun),
    Birthdays(Res.string.calendar_reminders_settings_birthdays, Res.drawable.ic_cake),
}

@Composable
private fun ReminderRows(
    settings: CalendarReminderSettings,
    actions: CalendarReminderSettingsActions,
) {
    val sheet = rememberBottomSheetState()
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf<DefaultRow?>(null) }
    DefaultRow.entries.forEachIndexed { index, row ->
        if (index > 0) RowDivider()
        ListRow(
            title = stringResource(row.title),
            supportingText =
                reminderSettingText(
                    when (row) {
                        DefaultRow.Timed -> settings.timed
                        DefaultRow.AllDay -> settings.allDay
                        DefaultRow.Birthdays -> settings.birthdays
                    },
                ),
            leading = { Icon(icon = row.icon, contentDescription = null) },
            trailing = { ListRowChevron() },
            onClick = {
                open = row
                scope.launch { sheet.expand() }
            },
        )
    }
    val hide: () -> Unit = { scope.launch { sheet.hide() } }
    BottomSheet(state = sheet, onDismiss = { open = null }, title = open?.let { stringResource(it.title) }) {
        when (open) {
            null -> {
                Unit
            }

            DefaultRow.Timed -> {
                ChoiceList(
                    choices =
                        listOf(Choice<ReminderChoice.Timed?>(null, stringResource(Res.string.calendar_reminders_none))) +
                            TIMED_REMINDER_MINUTES_CHOICES.map { minutes ->
                                val timed = ReminderChoice.Timed(minutes)
                                Choice<ReminderChoice.Timed?>(timed, reminderChoiceLabel(timed))
                            },
                    selected = settings.timed,
                    onChoose = { chosen ->
                        actions.onTimedChange(chosen)
                        hide()
                    },
                )
            }

            DefaultRow.AllDay -> {
                DayChoices(
                    choice = settings.allDay,
                    fallbackTime = DEFAULT_DAY_REMINDER_TIME,
                    timeLabel = stringResource(Res.string.calendar_reminders_settings_all_day_time),
                    onChange = actions.onAllDayChange,
                    onChosen = hide,
                )
            }

            DefaultRow.Birthdays -> {
                DayChoices(
                    choice = settings.birthdays,
                    fallbackTime = DEFAULT_BIRTHDAY_REMINDER_TIME,
                    timeLabel = stringResource(Res.string.calendar_reminders_settings_birthdays_time),
                    onChange = actions.onBirthdaysChange,
                    onChosen = hide,
                )
            }
        }
    }
}

/**
 * A day default's sheet: None or the day before, then, while it reminds, its time on the member's own clock,
 * which [fallbackTime] starts at once chosen from None. Choosing a day closes the sheet through [onChosen].
 */
@Composable
private fun DayChoices(
    choice: ReminderChoice.Day?,
    fallbackTime: LocalTime,
    timeLabel: String,
    onChange: (ReminderChoice.Day?) -> Unit,
    onChosen: () -> Unit,
) {
    ChoiceList(
        choices =
            listOf(Choice<Int?>(null, stringResource(Res.string.calendar_reminders_none))) +
                DAY_REMINDER_DAYS_CHOICES.map { days -> Choice<Int?>(days, reminderChoiceLabel(ReminderChoice.Day(days, fallbackTime))) },
        selected = choice?.daysBefore,
        onChoose = { days ->
            onChange(days?.let { ReminderChoice.Day(it, choice?.time ?: fallbackTime) })
            onChosen()
        },
    )
    if (choice != null) {
        TimeField(
            label = timeLabel,
            time = choice.time,
            onTimeChange = { time -> onChange(choice.copy(time = time)) },
            modifier = Modifier.padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
    }
    SheetHint(stringResource(Res.string.calendar_reminders_settings_time_zone))
}
