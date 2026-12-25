package com.nothomealone.settings.updates

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Server updates in light and dark, on a 360 × 780 dp phone, those whose key ends in `text-200` at 200% text, as
 * `screenshots/screens/<key>-<light|dark>.png`: the Nowaks' server as Anna, an admin, sees it.
 */
@OptIn(ExperimentalTestApi::class)
class UpdatesScreenshotTest {
    /** A state, and the row or button tapped to open what is drawn. */
    private class Scene(
        val uiState: UpdatesUiState,
        val tapped: String? = null,
    )

    private val scenes =
        mapOf(
            "15.2-updates" to Scene(UpdatesStates.loaded()),
            "15.2-updates-text-200" to Scene(UpdatesStates.loaded()),
            "15.2-updates-options" to Scene(UpdatesStates.loaded(), tapped = "More options"),
            "15.2-updates-notes" to Scene(UpdatesStates.loaded(), tapped = "All notes"),
            "15.2-updates-current" to Scene(UpdatesStates.loaded(UpdatesStates.upToDate)),
            "15.2-updates-current-text-200" to Scene(UpdatesStates.loaded(UpdatesStates.upToDate)),
            "15.2-updates-switched-off" to Scene(UpdatesStates.loaded(UpdatesStates.switchedOff)),
            "15.2-updates-git" to Scene(UpdatesStates.loaded(UpdatesStates.gitBranches)),
            "15.2-updates-git-branches" to Scene(UpdatesStates.loaded(UpdatesStates.gitBranches), tapped = "Branch"),
            "15.2-updates-offline" to Scene(UpdatesStates.loaded(offline = true)),
            "15.2-updates-loading" to Scene(UpdatesUiState()),
            "15.2-updates-could-not-load" to Scene(UpdatesUiState(overview = LoadState.Error(IOException("offline")))),
            "15.3-update-in-progress" to
                Scene(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false))),
            "15.3-update-in-progress-text-200" to
                Scene(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.BackingUp), serverAway = false))),
            "15.3-update-restarting" to
                Scene(UpdatesStates.loaded(card = UpdateCard.Progress(UpdatesStates.running(UpdateRunStep.Installing), serverAway = true))),
            "15.3-update-lost" to Scene(UpdatesStates.loaded(card = UpdateCard.Lost)),
            "15.4-update-installed" to
                Scene(UpdatesStates.loaded(UpdatesStates.upToDate, card = UpdateCard.Result(UpdatesStates.succeeded))),
            "15.4-update-rolled-back" to Scene(UpdatesStates.loaded(card = UpdateCard.Result(UpdatesStates.rolledBack))),
            "15.4-update-rolled-back-text-200" to Scene(UpdatesStates.loaded(card = UpdateCard.Result(UpdatesStates.rolledBack))),
            "15.6-updates-container" to Scene(UpdatesStates.loaded(UpdatesStates.container)),
            "15.6-updates-container-command" to Scene(UpdatesStates.loaded(UpdatesStates.container), tapped = "Show the command"),
            "15.7-update-interrupted" to Scene(UpdatesStates.loaded(UpdatesStates.interrupted)),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, fontScale = if (key.endsWith("text-200")) 2f else 1f, path = path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        fontScale: Float,
        path: String,
    ) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
        setContent {
            NhaTheme(mode) {
                WithFontScale(fontScale) {
                    UpdatesContent(scene.uiState, UpdatesActions(), UpdatesStates.clock)
                }
            }
        }
        waitForIdle()
        // The spinner shows only once loading takes a moment.
        if ("-loading-" in path) mainClock.advanceTimeBy(400)
        if (scene.tapped != null) {
            onNode((hasText(scene.tapped) or hasContentDescription(scene.tapped)) and hasClickAction()).performClick()
        }
        waitForIdle()
        onAllNodes(isRoot()).onFirst().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
