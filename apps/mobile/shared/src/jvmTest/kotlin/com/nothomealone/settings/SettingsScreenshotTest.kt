package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Settings (designs 5.1, 5.4, 5.5, 5.7 and 5.8) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna, an admin, on the Play build, Tomek, a Parent, and
 * Settings under the 13.9 alert of an admin who still needs a second step.
 */
@OptIn(ExperimentalTestApi::class)
class SettingsScreenshotTest {
    private class Scene(
        val content: @Composable () -> Unit,
        val act: ComposeUiTest.() -> Unit = {},
    )

    private val settings: @Composable () -> Unit = { SettingsContent(uiState = SettingsStates.anna, actions = SettingsActions()) }

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.1-settings" to Scene(settings),
            "5.8-settings-parent" to Scene({ SettingsContent(uiState = SettingsStates.tomek, actions = SettingsActions()) }),
            "13.9-settings-second-step" to
                Scene({
                    SettingsContent(
                        // An admin who still needs a second step acts as a Parent: Members only.
                        uiState = SettingsStates.tomek.copy(secondStepBanner = SecondStepBanner.AddSecondStep),
                        actions = SettingsActions(),
                    )
                }),
            "5.4-theme" to
                Scene(settings) {
                    // As a tap on the phone does, which leaves no focus ring behind.
                    clickOnUiThread(hasText("Theme") and hasRole(Role.Button))
                    waitFor(hasText("Applies to this phone only."))
                },
            "5.5-language" to
                Scene(settings) {
                    clickOnUiThread(hasText("Language") and hasRole(Role.Button))
                    waitFor(hasText("Notifications and push stay in your profile's language."))
                },
            "5.7-about" to
                Scene({
                    AboutContent(uiState = SettingsStates.about, actions = AboutActions(), snackbar = rememberSnackbarHostState())
                }),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { scene.content() } }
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
