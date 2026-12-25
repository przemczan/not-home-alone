package com.nothomealone.admin.family

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.SettingsStates
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Family and what opens from its dock in light and dark, on a 360 × 780 dp phone, those whose key ends in `text-200` at
 * 200% text, as `screenshots/screens/<key>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class FamilyScreenshotTest {
    /** A state, and the row tapped to open what is drawn. */
    private class Scene(
        val uiState: FamilySettingsUiState,
        val tapped: String? = null,
    )

    private val family = SettingsStates.family()

    private val scenes =
        mapOf(
            "14.7-family" to Scene(family),
            "14.7-family-text-200" to Scene(family),
            "14.7-family-loading" to Scene(FamilySettingsUiState()),
            "14.7-family-load-error" to Scene(FamilySettingsUiState(family = LoadState.Error(IOException("offline")))),
            "14.7-family-offline" to Scene(family.copy(offline = true)),
            "14.7-family-name" to Scene(family, "Family name"),
            "14.7-family-name-text-200" to Scene(family, "Family name"),
            "14.7-family-time-zone" to Scene(family, "Time zone"),
            "14.8-family-tasks-off" to Scene(SettingsStates.family(modules = SettingsStates.tasksOff)),
            "14.14-switch-off-module" to Scene(SettingsStates.switchingTasksOff),
            "14.14-switch-off-module-text-200" to Scene(SettingsStates.switchingTasksOff),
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
                    FamilySettingsContent(
                        uiState = scene.uiState,
                        actions = FamilySettingsActions(),
                        snackbar = rememberSnackbarHostState(),
                        clock = SettingsStates.clock,
                    )
                }
            }
        }
        waitForIdle()
        // The spinner shows only once loading takes a moment.
        if ("-loading-" in path) mainClock.advanceTimeBy(400)
        scene.tapped?.let { clickOnUiThread(hasText(it) and hasClickAction()) }
        waitForIdle()
        onAllNodes(isRoot()).onFirst().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
