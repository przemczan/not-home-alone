package com.nothomealone.calendar

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsActions
import com.nothomealone.calendar.ui.reminders.CalendarReminderSettingsSection
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.settings.notifications.EmailAvailability
import com.nothomealone.settings.notifications.NotificationSettings
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.notifications.NotificationTypeSetting
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.settings.notifications.QuietHours
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.LocalTime
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Notifications (design 5.2) with the default calendar reminders at the top of the Calendar group, and the sheet
 * of all-day events' default, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna with the server's defaults.
 */
@OptIn(ExperimentalTestApi::class)
class CalendarReminderSettingsScreenshotTest {
    private val reminders =
        object : NotificationSettingsSection {
            @Composable
            override fun Content() {
                CalendarReminderSettingsSection(
                    settings = LoadState.Content(FakeCalendarRepository.DEFAULT_SETTINGS, FakeCalendarRepository.LOADED_AT),
                    actions = CalendarReminderSettingsActions(),
                )
            }
        }

    private val scenes: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "5.2-calendar-reminders" to {},
            "5.2-calendar-reminders-all-day" to {
                clickOnUiThread(hasText("All-day events: remind me") and hasRole(Role.Button))
                waitFor(hasText("All-day events: at"))
            },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, act) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                NotificationSettingsContent(
                                    uiState = NotificationSettingsStates.loaded(CalendarNotificationStates.withCalendar),
                                    actions = NotificationSettingsActions(),
                                    snackbar = rememberSnackbarHostState(),
                                    deviceSection = NotificationsDeviceSection.None,
                                    moduleSections = mapOf(ModuleKeys.CALENDAR to reminders),
                                )
                            }
                        }
                        waitForIdle()
                        act()
                        waitForIdle()
                        // A sheet is a popup, a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}

/** Notification settings with the calendar's types, its group after chat's so it shows on a phone's first screen. */
internal object CalendarNotificationStates {
    private fun type(
        moduleKey: String?,
        name: String,
        labelKey: String,
        email: Boolean = false,
    ) = NotificationTypeSetting(
        type = if (moduleKey == null) name else "$moduleKey.$name",
        moduleKey = moduleKey,
        namespace = moduleKey ?: "notifications",
        labelKey = labelKey,
        inApp = true,
        push = true,
        email = email,
        emailOffered = moduleKey != "chat",
    )

    val withCalendar =
        NotificationSettings(
            timeZone = "Europe/Warsaw",
            quietHours = QuietHours(enabled = true, from = LocalTime(22, 0), to = LocalTime(7, 0)),
            emailAvailability = EmailAvailability.Available,
            types =
                listOf(
                    type(null, "backup-failed", "types.backup-failed", email = true),
                    type("chat", "mention", "notifications.mention.settingsLabel"),
                    type("calendar", "event-reminder", "notifications.eventReminder.settingsLabel"),
                    type("calendar", "birthday-reminder", "notifications.birthdayReminder.settingsLabel"),
                    type("calendar", "mentioned", "notifications.mentioned.settingsLabel"),
                    type("tasks", "task-given", "notifications.taskGiven.settingsLabel"),
                ),
        )
}
