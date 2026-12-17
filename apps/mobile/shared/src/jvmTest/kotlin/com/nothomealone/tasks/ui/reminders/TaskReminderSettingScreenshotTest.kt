package com.nothomealone.tasks.ui.reminders

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.NotificationSettingsSection
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.tasks.data.TaskReminderSetting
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
import kotlin.time.Instant

/**
 * Notifications (design 5.2) with the task reminder setting at the top of the Tasks group, and its sheet of
 * how long before a timed task reminds, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna.
 */
@OptIn(ExperimentalTestApi::class)
class TaskReminderSettingScreenshotTest {
    private val reminders =
        object : NotificationSettingsSection {
            @Composable
            override fun Content() {
                TaskReminderSettingSection(
                    setting = LoadState.Content(TaskReminderSetting(LocalTime(8, 0), 60), Instant.parse("2026-12-16T08:00:00Z")),
                    onDayTimeChange = {},
                    onMinutesBeforeChange = {},
                )
            }
        }

    private val scenes: Map<String, ComposeUiTest.() -> Unit> =
        mapOf(
            "5.2-task-reminders" to {},
            "5.2-task-reminders-before" to {
                clickOnUiThread(hasText("Tasks with a time: remind me") and hasRole(Role.Button))
                waitFor(hasText("1 day before"))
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
                                    uiState = NotificationSettingsStates.loaded(NotificationSettingsStates.anna),
                                    actions = NotificationSettingsActions(),
                                    snackbar = rememberSnackbarHostState(),
                                    deviceSection = NotificationsDeviceSection.None,
                                    moduleSections = mapOf(ModuleKeys.TASKS to reminders),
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
