package com.nothomealone.admin

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.family.FamilySettingsActions
import com.nothomealone.admin.family.FamilySettingsContent
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.admin.modules.ModulesSettingsActions
import com.nothomealone.admin.modules.ModulesSettingsContent
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Settings › Family and Settings › Modules (designs 14.7, 14.8 and 14.14) in light and dark, on a 360 × 780 dp
 * phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`: the Nowaks as Anna, an admin, sees them.
 */
@OptIn(ExperimentalTestApi::class)
class AdminSettingsScreenshotTest {
    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "14.7-family-settings" to {
                FamilySettingsContent(
                    uiState = SettingsStates.family(),
                    actions = FamilySettingsActions(),
                    snackbar = rememberSnackbarHostState(),
                    deviceTimeZone = "Europe/Warsaw",
                )
            },
            "14.8-modules" to {
                ModulesSettingsContent(
                    uiState = SettingsStates.modules(),
                    actions = ModulesSettingsActions(),
                    snackbar = rememberSnackbarHostState(),
                )
            },
            "14.14-switch-off-module" to {
                ModulesSettingsContent(
                    uiState =
                        SettingsStates.modules(
                            modules = MembersStates.content(SettingsStates.allOn),
                            confirmingOff = SettingsStates.switchingTasksOff,
                        ),
                    actions = ModulesSettingsActions(),
                    snackbar = rememberSnackbarHostState(),
                )
            },
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { scene() } }
                        waitForIdle()
                        // A dialog is a popup, a root of its own over the screen's: the last root shows both.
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
