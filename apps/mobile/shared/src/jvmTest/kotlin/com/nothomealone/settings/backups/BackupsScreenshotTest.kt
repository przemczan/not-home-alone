package com.nothomealone.settings.backups

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Settings › Backups (designs 15.1 and 15.5) in light and dark, on a 360 × 780 dp phone (15.5 drawn whole), as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: the Nowaks' server as Anna, an admin, sees it.
 */
@OptIn(ExperimentalTestApi::class)
class BackupsScreenshotTest {
    /** Each scene and its height: 15.5 is drawn whole, down to the Free space card's alert below the fold. */
    private val scenes: Map<String, Pair<Int, @Composable () -> Unit>> =
        mapOf(
            "15.1-backups" to (HEIGHT to { Backups(BackupsStates.loaded()) }),
            "15.5-backup-failed" to (LONG_HEIGHT to { Backups(BackupsStates.loaded(BackupsStates.failing)) }),
        )

    @Composable
    private fun Backups(uiState: BackupsUiState) {
        BackupsContent(
            uiState = uiState,
            actions = BackupsActions(),
            snackbar = rememberSnackbarHostState(),
            timeZone = BackupsStates.timeZone,
        )
    }

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            val (height, content) = scene
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = height) {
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
        const val LONG_HEIGHT = 1400
    }
}
