package com.nothomealone.settings.backups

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
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Backups in light and dark, on a 360 × 780 dp phone, those whose key ends in `text-200` at 200% text, as
 * `screenshots/screens/<key>-<light|dark>.png`: the Nowaks' server as Anna, an admin, sees it.
 */
@OptIn(ExperimentalTestApi::class)
class BackupsScreenshotTest {
    /** A state, and the row or button tapped to open what is drawn. */
    private class Scene(
        val uiState: BackupsUiState,
        val tapped: String? = null,
    )

    private val scenes =
        mapOf(
            "15.1-backups" to Scene(BackupsStates.loaded()),
            "15.1-backups-text-200" to Scene(BackupsStates.loaded()),
            "15.1-backups-many" to Scene(BackupsStates.loaded(BackupsStates.many)),
            "15.1-backups-new" to Scene(BackupsStates.loaded(BackupsStates.new)),
            "15.1-backups-new-text-200" to Scene(BackupsStates.loaded(BackupsStates.new)),
            "15.1-backups-running" to Scene(BackupsStates.loaded(backingUp = true)),
            "15.1-backups-offline" to Scene(BackupsStates.loaded(offline = true)),
            "15.1-backups-loading" to Scene(BackupsUiState()),
            "15.1-backups-could-not-load" to Scene(BackupsUiState(status = LoadState.Error(IOException("offline")))),
            "15.1-backup" to Scene(BackupsStates.loaded(), tapped = "Last night"),
            "15.1-backup-text-200" to Scene(BackupsStates.loaded(), tapped = "Last night"),
            "15.1-backup-folder" to Scene(BackupsStates.loaded(), tapped = "/mnt/usb-backup"),
            "15.5-backup-failed" to Scene(BackupsStates.loaded(BackupsStates.failing)),
            "15.5-backup-disk-gone" to Scene(BackupsStates.loaded(BackupsStates.diskGone)),
            "15.5-backup-disk-gone-text-200" to Scene(BackupsStates.loaded(BackupsStates.diskGone)),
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
                    BackupsContent(scene.uiState, BackupsActions(), rememberSnackbarHostState(), BackupsStates.clock)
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
