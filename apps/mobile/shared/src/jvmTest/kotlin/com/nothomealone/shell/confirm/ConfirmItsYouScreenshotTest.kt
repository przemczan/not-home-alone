package com.nothomealone.shell.confirm

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Confirm it's you in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`:
 * 13.6 after a wrong password, and 13.7 for a member with no password; each again with a passkey the app can
 * use, 13.7's with a linked sign-in the web confirms.
 */
@OptIn(ExperimentalTestApi::class)
class ConfirmItsYouScreenshotTest {
    private val scenes: Map<String, ConfirmPrompt> =
        mapOf(
            "13.6-confirm-its-you" to ConfirmPrompt(hasPassword = true, otherWays = false, error = ConfirmError.WrongPassword),
            "13.7-confirm-its-you-no-password" to ConfirmPrompt(hasPassword = false, otherWays = true),
            "13.6-confirm-its-you-passkey" to ConfirmPrompt(hasPassword = true, otherWays = false, passkey = true),
            "13.7-confirm-its-you-passkey" to ConfirmPrompt(hasPassword = false, otherWays = true, passkey = true),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, prompt) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                ConfirmItsYouSheet(
                                    state = rememberBottomSheetState(initialValue = BottomSheetValue.Expanded),
                                    prompt = prompt,
                                    password = rememberTextFieldState(),
                                    actions = ConfirmItsYouActions(),
                                )
                            }
                        }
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
