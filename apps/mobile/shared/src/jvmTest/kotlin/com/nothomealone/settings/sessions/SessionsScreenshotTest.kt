package com.nothomealone.settings.sessions

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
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
 * Signed-in devices and what opens from its dock, in light and dark on a 360 × 780 dp phone, as
 * `screenshots/screens/5.6-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class SessionsScreenshotTest {
    private class Scene(
        val uiState: SessionsUiState = SessionsStates.loaded(SessionsStates.anna),
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private fun open(matcher: SemanticsMatcher): ComposeUiTest.() -> Unit = { clickOnUiThread(matcher) }

    private val laptop = hasText("Firefox on Windows") and hasRole(Role.Button)

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.6-sessions" to Scene(),
            "5.6-sessions-text-200" to Scene(fontScale = 2f),
            "5.6-sessions-many" to Scene(SessionsStates.loaded(SessionsStates.many)),
            "5.6-sessions-loading" to Scene(SessionsUiState()),
            "5.6-sessions-could-not-load" to Scene(SessionsUiState(sessions = LoadState.Error(IllegalStateException()))),
            "5.6-session" to Scene(act = open(laptop)),
            "5.6-session-text-200" to Scene(fontScale = 2f, act = open(laptop)),
            "5.6-sessions-options" to Scene(act = open(hasContentDescription("More options"))),
            "5.6-sign-out-everywhere" to Scene(SessionsStates.loaded(SessionsStates.anna).copy(confirmingEndAll = true)),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                WithFontScale(scene.fontScale) {
                                    SessionsContent(scene.uiState, SessionsActions(), rememberSnackbarHostState(), SessionsStates.clock)
                                }
                            }
                        }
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
    }
}
