package com.nothomealone.settings.updates

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Settings › Updates (designs 15.2, 15.3, 15.4, 15.6 and 15.7) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: the Nowaks' server as Anna, an admin, sees it.
 */
@OptIn(ExperimentalTestApi::class)
class UpdatesScreenshotTest {
    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "15.2-updates" to { Updates(UpdatesStates.loaded()) },
            "15.3-update-in-progress" to {
                Updates(
                    UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false)),
                )
            },
            "15.3-update-restarting" to {
                Updates(
                    UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = true)),
                )
            },
            "15.4-update-rolled-back" to {
                Updates(
                    UpdatesStates.loaded(
                        UpdatesStates.newer.copy(run = UpdatesStates.rolledBack),
                        card = UpdateCard.Result(UpdatesStates.rolledBack),
                    ),
                )
            },
            "15.6-updates-container" to { Updates(UpdatesStates.loaded(UpdatesStates.container)) },
            "15.7-update-interrupted" to { Updates(UpdatesStates.loaded(UpdatesStates.interrupted)) },
        )

    @Composable
    private fun Updates(uiState: UpdatesUiState) {
        UpdatesContent(uiState = uiState, actions = UpdatesActions(), timeZone = UpdatesStates.timeZone)
    }

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, content) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { content() } }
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
    }
}
