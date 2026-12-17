package com.nothomealone.repeat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.DayOfWeek.THURSDAY
import kotlinx.datetime.DayOfWeek.TUESDAY
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The repeat sheet (design 9.8) in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: every week on Tuesday and Thursday as the
 * design has it, and every month until a date, from a due date of Thursday 17 December 2026.
 */
@OptIn(ExperimentalTestApi::class)
class RepeatScreenshotTest {
    private val scenes: Map<String, Repeat> =
        mapOf(
            "9.8-repeat" to Repeat.Weekly(1, setOf(TUESDAY, THURSDAY), RepeatEnd.Never),
            "9.8-repeat-monthly-until" to Repeat.Monthly(2, 17, RepeatEnd.On(LocalDate(2027, 6, 30))),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, repeat) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
                                    RepeatSheet(
                                        state = rememberBottomSheetState(BottomSheetValue.Expanded),
                                        repeat = repeat,
                                        firstDate = LocalDate(2026, 12, 17),
                                        onRepeatChange = {},
                                    )
                                }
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
