package com.nothomealone.states

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.NotOpenContent
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The screens that say why one can't be opened in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class UnreachableScreensScreenshotTest {
    private val screens: Map<String, @Composable () -> Unit> =
        mapOf(
            "11.13-switched-off" to { SwitchedOffScreen(module = "Tasks", onGoToToday = {}, onBack = {}) },
            "11.13-switched-off-text-200" to { WithFontScale(2f) { SwitchedOffScreen(module = "Tasks", onGoToToday = {}, onBack = {}) } },
            "11.14-not-available" to { Backups() },
            "11.14-not-available-text-200" to { WithFontScale(2f) { Backups() } },
        )

    /** Backups as a Parent who isn't an admin finds it. */
    @Composable
    private fun Backups() =
        NotOpenContent(
            title = "Backups",
            row = FamilyRow.Backups,
            viewer = MembersStates.tomekViewer,
            members = MembersStates.few,
            onGoToToday = {},
            onBack = {},
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        screens.forEach { (key, screen) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { screen() } }
                        onRoot().captureRoboImage(path)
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
