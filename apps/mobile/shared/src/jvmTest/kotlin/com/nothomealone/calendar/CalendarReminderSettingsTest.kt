package com.nothomealone.calendar

import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.nothomealone.calendar.data.CalendarReminderSettings
import com.nothomealone.calendar.data.CalendarRepository
import com.nothomealone.calendar.data.ReminderChoice
import com.nothomealone.calendar.ui.reminders.CalendarNotificationSettings
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsActions
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsNotice
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsViewModel
import com.nothomealone.calendar.ui.reminders.CalendarRemindersContent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalTime
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The default calendar reminders on their own screen, and in Settings › Notifications at the top of the Calendar group. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CalendarReminderSettingsTest {
    private val repository = CalendarFixture.repository()
    private val defaults = FakeCalendarRepository.DEFAULT_SETTINGS

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** The model with its settings collected, as the section collects them. */
    private fun TestScope.model(calendar: CalendarRepository = repository): CalendarReminderSettingsViewModel {
        val model = CalendarReminderSettingsViewModel(calendar, OfflineState(JvmNetworkMonitor()), AppScope())
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.settings.collect {} }
        return model
    }

    @Test
    fun eachChangeSavesTheThreeTogether() =
        runTest {
            val model = model()

            model.onTimedChange(ReminderChoice.Timed(15))
            model.onAllDayChange(null)
            model.onBirthdaysChange(ReminderChoice.Day(7, LocalTime(9, 0)))

            assertEquals(
                listOf(
                    defaults.copy(timed = ReminderChoice.Timed(15)),
                    defaults.copy(timed = ReminderChoice.Timed(15), allDay = null),
                    defaults.copy(timed = ReminderChoice.Timed(15), allDay = null, birthdays = ReminderChoice.Day(7, LocalTime(9, 0))),
                ),
                repository.settingsWrites,
            )
            assertEquals(repository.settingsWrites.last(), (model.settings.value as LoadState.Content).data)
        }

    @Test
    fun choosingWhatIsSetAlreadySavesNothing() =
        runTest {
            val model = model()

            model.onTimedChange(defaults.timed)

            assertTrue(repository.settingsWrites.isEmpty())
        }

    @Test
    fun aFailedSaveGoesBackAndSaysSo() =
        runTest {
            repository.failure = IllegalStateException("The server refused it")
            val model = model()
            val notices = mutableListOf<CalendarReminderSettingsNotice>()
            val notice = backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { notices += model.notices.first() }

            model.onTimedChange(ReminderChoice.Timed(5))

            assertEquals(defaults, (model.settings.value as LoadState.Content).data)
            notice.join()
            assertEquals(listOf<CalendarReminderSettingsNotice>(CalendarReminderSettingsNotice.SaveFailed), notices)
        }

    @Test
    fun aPickStillOnItsWayIsSavedAfterTheScreenIsLeft() =
        runTest {
            val answers = CompletableDeferred<Unit>()
            val slow =
                object : CalendarRepository by repository {
                    override suspend fun setReminderSettings(settings: CalendarReminderSettings): CalendarReminderSettings {
                        answers.await()
                        return repository.setReminderSettings(settings)
                    }
                }
            val model = model(slow)
            model.onTimedChange(ReminderChoice.Timed(15))

            model.viewModelScope.cancel()
            answers.complete(Unit)

            assertEquals(listOf(defaults.copy(timed = ReminderChoice.Timed(15))), repository.settingsWrites)
        }

    @Test
    fun aPickInNotificationsSavesIt() =
        runComposeUiTest {
            val model = CalendarReminderSettingsViewModel(repository, OfflineState(JvmNetworkMonitor()), AppScope())
            setContent {
                NhaTheme {
                    NotificationSettingsContent(
                        uiState = NotificationSettingsStates.loaded(CalendarNotificationStates.withCalendar),
                        actions = NotificationSettingsActions(),
                        snackbar = rememberSnackbarHostState(),
                        deviceSection = NotificationsDeviceSection.None,
                        moduleSections = mapOf(ModuleKeys.CALENDAR to CalendarNotificationSettings { model }),
                    )
                }
            }
            waitFor(hasText("1 day before at 18:00"))
            onNode(hasText("On the day at 08:00")).assertExists()

            onNode(hasText("Reminders: timed events") and hasRole(Role.Button)).performClick()
            waitFor(hasText("15 minutes before"))
            onNode(hasText("15 minutes before")).performClick()
            waitFor(hasText("Reminders: timed events") and hasText("15 minutes before"))

            assertEquals(listOf(defaults.copy(timed = ReminderChoice.Timed(15))), repository.settingsWrites)
        }

    @Test
    fun aPickOnTheirOwnScreenSavesAndClosesThePanel() =
        runComposeUiTest {
            val model = CalendarReminderSettingsViewModel(repository, OfflineState(JvmNetworkMonitor()), AppScope())
            setContent {
                NhaTheme {
                    val settings by model.settings.collectAsStateWithLifecycle()
                    CalendarRemindersContent(settings, CalendarReminderSettingsActions(onAllDayChange = model::onAllDayChange))
                }
            }
            waitFor(hasText("1 day before at 18:00"))

            onNode(hasTestTag("default-reminder-AllDay")).performClick()
            waitFor(hasText("At what time"))
            onNode(hasText("None")).performClick()
            waitUntil { onAllNodes(hasText("At what time")).fetchSemanticsNodes().isEmpty() }

            assertEquals(listOf(defaults.copy(allDay = null)), repository.settingsWrites)
        }
}
