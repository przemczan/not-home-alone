package com.nothomealone.appupdate

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * App updates (docs/mobile-app/decisions/0026) listing the versions on GitHub, the newest chosen, in light
 * and dark, on a 360 × 780 dp phone, as `screenshots/screens/app-updates-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class AppUpdatesScreenshotTest {
    @Test
    fun theListLooksAsRecorded() {
        val failures = mutableListOf<String>()
        listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
            val path = "screenshots/screens/app-updates-${mode.name.lowercase()}.png"
            try {
                runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                    setContent {
                        NhaTheme(mode) {
                            AppUpdatesContent(
                                uiState = AppUpdatesStates.list,
                                actions = AppUpdatesActions(),
                                snackbar = rememberSnackbarHostState(),
                                timeZone = TimeZone.UTC,
                            )
                        }
                    }
                    waitForIdle()
                    onAllNodes(isRoot()).onFirst().captureRoboImage(path)
                }
            } catch (error: AssertionError) {
                failures += "$path: ${error.message}"
            } catch (error: Exception) {
                fail("$path couldn't be rendered", error)
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
