package com.nothomealone.shell.confirm

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Confirm it's you in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`:
 * with a password, wrong once, and every other way beside it, and for a member with none.
 */
@OptIn(ExperimentalTestApi::class)
class ConfirmItsYouScreenshotTest {
    private class Scene(
        val prompt: ConfirmPrompt,
        val fontScale: Float = 1f,
    )

    private val everyWay = ConfirmPrompt(hasPassword = true, otherWays = true, passkey = true, act = ConfirmedAct.ChangingSignInMethods)
    private val wrong = ConfirmPrompt(hasPassword = true, otherWays = false, error = ConfirmError.WrongPassword)

    private val scenes: Map<String, Scene> =
        mapOf(
            "13.6-confirm-its-you" to Scene(wrong.copy(act = ConfirmedAct.UpdatingServer)),
            "13.6-confirm-its-you-every-way" to Scene(everyWay),
            "13.6-confirm-its-you-text-200" to Scene(everyWay.copy(error = ConfirmError.WrongPassword), fontScale = 2f),
            "13.7-confirm-its-you-no-password" to Scene(ConfirmPrompt(hasPassword = false, otherWays = true)),
            "13.7-confirm-its-you-passkey" to
                Scene(ConfirmPrompt(hasPassword = false, otherWays = true, passkey = true, act = ConfirmedAct.DeletingAccount)),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                WithFontScale(scene.fontScale) {
                                    PanelOverScreen(
                                        panel = confirmItsYouPanel(scene.prompt, rememberTextFieldState(), ConfirmItsYouActions()),
                                        open = true,
                                        onGone = {},
                                    )
                                }
                            }
                        }
                        waitForIdle()
                        // The panel is a popup, a root of its own over the screen's: the last root shows both.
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
