package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Notifications (design 5.2), also with email that can't be sent for want of a confirmed address, and its
 * quiet hours sheet (5.3) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna, an admin. The section about this
 * phone is push's to draw, so it shows nothing here.
 */
@OptIn(ExperimentalTestApi::class)
class NotificationSettingsScreenshotTest {
    private class Scene(
        val settings: NotificationSettings = NotificationSettingsStates.anna,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun content(settings: NotificationSettings): @Composable () -> Unit =
        {
            NotificationSettingsContent(
                uiState = NotificationSettingsStates.loaded(settings),
                actions = NotificationSettingsActions(),
                snackbar = rememberSnackbarHostState(),
                deviceSection = NotificationsDeviceSection.None,
            )
        }

    private val scenes: Map<String, Scene> =
        mapOf(
            // Chat's types have no email switch.
            "5.2-notifications" to Scene(),
            "5.2-notifications-email-unavailable" to
                Scene(NotificationSettingsStates.anna.copy(emailAvailability = EmailAvailability.NoConfirmedEmail)),
            "5.3-quiet-hours" to
                Scene {
                    // As a tap on the phone does, which leaves no focus ring behind.
                    clickOnUiThread(hasText("Quiet hours") and hasRole(Role.Button))
                    waitFor(hasText("Save quiet hours"))
                },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { content(scene.settings)() } }
                        waitForIdle()
                        scene.act(this)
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
