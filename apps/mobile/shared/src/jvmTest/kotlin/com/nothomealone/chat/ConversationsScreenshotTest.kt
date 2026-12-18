package com.nothomealone.chat

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.chat.ui.ConversationsActions
import com.nothomealone.chat.ui.ConversationsContent
import com.nothomealone.chat.ui.ConversationsUiState
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The conversations (design 7.1) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: [ConversationsContent] with a fixed state.
 */
@OptIn(ExperimentalTestApi::class)
class ConversationsScreenshotTest {
    private class Scene(
        val uiState: ConversationsUiState,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val scenes: Map<String, Scene> =
        mapOf(
            "7.1-conversations" to Scene(ChatStates.listState()),
            "7.1-conversation-actions" to
                Scene(ChatStates.listState()) {
                    onNode(hasText("Parents") and hasRole(Role.Button)).performTouchInput { longClick() }
                    waitFor(hasText("Parents") and isHeading())
                },
            "7.1-new-conversation" to
                Scene(ChatStates.listState()) {
                    onNode(hasContentDescription("New conversation") and hasRole(Role.Button)).performClick()
                    waitFor(hasText("New conversation") and isHeading())
                },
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
                                CompositionLocalProvider(LocalShellChrome provides ChatStates.chrome) {
                                    ConversationsContent(
                                        uiState = scene.uiState,
                                        now = ChatStates.NOW,
                                        timeZone = TimeZone.UTC,
                                        actions = ConversationsActions(),
                                        snackbar = rememberSnackbarHostState(),
                                    )
                                }
                            }
                        }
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

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
