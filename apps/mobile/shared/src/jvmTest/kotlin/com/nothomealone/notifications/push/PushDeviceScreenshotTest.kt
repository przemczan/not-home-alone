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
import com.nothomealone.settings.notifications.NotificationSettingsActions
import com.nothomealone.settings.notifications.NotificationSettingsContent
import com.nothomealone.settings.notifications.NotificationSettingsStates
import com.nothomealone.settings.notifications.NotificationsDeviceSection
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Notifications (design 5.2) with this phone's section in each state push can be in, and the notification
 * ask (1.7) drawn on its own, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class PushDeviceScreenshotTest {
    private class Scene(
        val content: @Composable () -> Unit,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun settings(state: PushState): @Composable () -> Unit =
        {
            NotificationSettingsContent(
                uiState = NotificationSettingsStates.loaded(NotificationSettingsStates.anna),
                actions = NotificationSettingsActions(),
                snackbar = rememberSnackbarHostState(),
                deviceSection = FixedSection(state),
            )
        }

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.2-push-on" to Scene(settings(PushState.Active(NTFY.packageName, listOf(NTFY)))),
            "5.2-push-on-distributors" to Scene(settings(PushState.Active(EMBEDDED.packageName, listOf(EMBEDDED, NTFY)))),
            "5.2-push-distributor-picker" to
                Scene(settings(PushState.Active(EMBEDDED.packageName, listOf(EMBEDDED, NTFY)))) {
                    clickOnUiThread(hasText("Distributor") and hasRole(Role.Button))
                    waitFor(hasText("Choose a distributor"))
                },
            "5.2-push-permission-needed" to Scene(settings(PushState.PermissionNeeded)),
            "5.2-push-blocked" to Scene(settings(PushState.BlockedByAndroid)),
            "5.2-push-no-distributor" to Scene(settings(PushState.NoDistributor)),
            "5.2-push-shared-device" to Scene(settings(PushState.SharedDevice)),
            "1.7-notification-ask" to
                Scene({
                    NotificationAskSheet(
                        state = rememberBottomSheetState(initialValue = BottomSheetValue.Expanded),
                        onTurnOn = {},
                        onNotNow = {},
                        onDismiss = {},
                    )
                }),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { scene.content() } }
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

    /** The section as push draws it, at a fixed [state]. */
    private class FixedSection(
        private val state: PushState,
    ) : NotificationsDeviceSection {
        @Composable
        override fun Content() = PushDeviceContent(state = state, actions = PushDeviceActions())
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        val EMBEDDED = PushDistributor("com.nothomealone", "NotHomeAlone", embedded = true)
    }
}
