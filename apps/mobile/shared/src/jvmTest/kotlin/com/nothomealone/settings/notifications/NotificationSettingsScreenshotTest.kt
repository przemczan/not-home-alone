package com.nothomealone.settings.notifications

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notifications.push.NTFY
import com.nothomealone.notifications.push.PushState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Notifications, a type's switches and quiet hours in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna, an admin, with push on on this phone.
 */
@OptIn(ExperimentalTestApi::class)
class NotificationSettingsScreenshotTest {
    private class Scene(
        val uiState: NotificationSettingsUiState = NotificationSettingsStates.loaded(NotificationSettingsStates.anna),
        val fontScale: Float = 1f,
        val height: Int = HEIGHT,
        val act: ComposeUiTest.() -> Unit = {},
    )

    /** Opens what the row named [text] opens, as a tap on the phone does, which leaves no focus ring behind. */
    private fun open(text: String): ComposeUiTest.() -> Unit = { clickOnUiThread(hasText(text) and hasRole(Role.Button)) }

    private val loaded = NotificationSettingsStates.loaded(NotificationSettingsStates.anna)
    private val noConfirmedEmail =
        NotificationSettingsStates.loaded(
            NotificationSettingsStates.short.copy(emailAvailability = EmailAvailability.NoConfirmedEmail),
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.2-notifications" to Scene(),
            "5.2-notifications-text-200" to Scene(fontScale = 2f),
            "5.2-notifications-every-type" to
                Scene(NotificationSettingsStates.loaded(NotificationSettingsStates.everyType), height = EVERY_TYPE_HEIGHT),
            "5.2-notifications-loading" to Scene(NotificationSettingsUiState()),
            "5.2-notifications-offline" to Scene(loaded.copy(offline = true)),
            "5.2-notifications-could-not-load" to
                Scene(NotificationSettingsUiState(settings = LoadState.Error(IllegalStateException()))),
            "5.2-notifications-find" to Scene { onNode(hasSetTextAction()).performTextInput("tas") },
            "5.2-notification-type" to Scene(act = open("Tasks given to you")),
            "5.2-notification-type-text-200" to Scene(noConfirmedEmail, fontScale = 2f, act = open("Backup failed")),
            "5.2-notifications-email-unavailable" to Scene(noConfirmedEmail, act = open("Tasks given to you")),
            "5.2-notification-type-connections" to
                Scene(
                    NotificationSettingsStates.loaded(NotificationSettingsStates.everyType),
                    height = EVERY_TYPE_HEIGHT,
                    act = open("Messages from connections"),
                ),
            "5.3-quiet-hours" to Scene(act = open("Quiet hours")),
            "5.3-quiet-hours-text-200" to Scene(loaded.copy(quietHoursSameTimes = true), fontScale = 2f, act = open("Quiet hours")),
        )

    @Composable
    private fun Settings(scene: Scene) =
        NotificationSettingsContent(
            uiState = scene.uiState,
            actions = NotificationSettingsActions(),
            snackbar = rememberSnackbarHostState(),
            deviceSection = FixedPhonePush(PushState.Active(NTFY.packageName, listOf(NTFY))),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = scene.height) {
                        setContent { NhaTheme(mode) { WithFontScale(scene.fontScale) { Settings(scene) } } }
                        waitForIdle()
                        // The spinner shows only once loading takes a moment.
                        if ("-loading-" in path) mainClock.advanceTimeBy(400)
                        scene.act(this)
                        waitForIdle()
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

        /** High enough for every type on one picture. */
        const val EVERY_TYPE_HEIGHT = 2_500
    }
}
