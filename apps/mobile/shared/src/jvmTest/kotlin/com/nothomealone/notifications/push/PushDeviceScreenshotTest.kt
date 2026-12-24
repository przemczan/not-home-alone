package com.nothomealone.notifications.push

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.notifications.FixedPhonePush
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.WithFontScale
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
 * Notifications with this phone's section in each state push can be in, and the notification ask, in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class PushDeviceScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun settings(
        state: PushState,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        NotificationSettingsContent(
            uiState = NotificationSettingsStates.loaded(NotificationSettingsStates.anna),
            actions = NotificationSettingsActions(),
            snackbar = rememberSnackbarHostState(),
            deviceSection = FixedPhonePush(state),
        )
    }

    private fun ask(fontScale: Float = 1f) =
        Scene(fontScale) {
            PanelOverScreen(notificationAskPanel(onTurnOn = {}, onNotNow = {}), open = true, onGone = {})
        }

    private val severalDistributors = PushState.Active(EMBEDDED.packageName, listOf(EMBEDDED, NTFY))

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.2-push-on-distributors" to settings(severalDistributors),
            "5.2-push-distributor-picker" to
                settings(severalDistributors) {
                    clickOnUiThread(hasText("Distributor") and hasRole(Role.Button))
                    waitFor(hasText("Choose a distributor"))
                },
            "5.2-push-off" to settings(PushState.TurnedOff),
            "5.2-push-off-text-200" to settings(PushState.TurnedOff, fontScale = 2f),
            "5.2-push-blocked" to settings(PushState.BlockedByAndroid),
            "5.2-push-no-distributor" to settings(PushState.NoDistributor),
            "5.2-push-shared-device" to settings(PushState.SharedDevice),
            "5.2-push-not-on-ios" to settings(PushState.NotOnThisPlatform),
            "1.7-notification-ask" to ask(),
            "1.7-notification-ask-text-200" to ask(fontScale = 2f),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
                        waitForIdle()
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
        val EMBEDDED = PushDistributor("com.nothomealone", "NotHomeAlone", embedded = true)
    }
}
