package com.nothomealone.settings.sessions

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
 * Sessions (design 5.6) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/5.6-sessions-<light|dark>.png`: Anna's phone, her laptop and her tablet.
 */
@OptIn(ExperimentalTestApi::class)
class SessionsScreenshotTest {
    @Test
    fun theScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
            val path = "screenshots/screens/5.6-sessions-${mode.name.lowercase()}.png"
            try {
                runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                    setContent {
                        NhaTheme(mode) {
                            SessionsContent(
                                uiState = SessionsStates.loaded(SessionsStates.anna),
                                actions = SessionsActions(),
                                snackbar = rememberSnackbarHostState(),
                                now = SessionsStates.now,
                                timeZone = SessionsStates.timeZone,
                            )
                        }
                    }
                    waitForIdle()
                    onAllNodes(isRoot()).onLast().captureRoboImage(path)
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
