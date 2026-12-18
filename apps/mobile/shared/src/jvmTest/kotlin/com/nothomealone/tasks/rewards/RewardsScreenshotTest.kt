package com.nothomealone.tasks.rewards

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.tasks.rewards.ui.AdjustPointsSheetContent
import com.nothomealone.tasks.rewards.ui.ManageRewardsActions
import com.nothomealone.tasks.rewards.ui.ManageRewardsContent
import com.nothomealone.tasks.rewards.ui.PointsHistoryActions
import com.nothomealone.tasks.rewards.ui.PointsHistoryContent
import com.nothomealone.tasks.rewards.ui.RewardsContent
import com.nothomealone.tasks.rewards.ui.RewardsScreenActions
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Points and rewards (design 9.5) as Ola and as Anna, a Parent, Ola's points history as Anna opens it with "Add or
 * take away points" over it, and Manage rewards, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, with [RewardsStates]' family.
 */
@OptIn(ExperimentalTestApi::class)
class RewardsScreenshotTest {
    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "9.5-rewards-child" to {
                RewardsContent(RewardsStates.childState(), rememberSnackbarHostState(), RewardsScreenActions())
            },
            "9.5-rewards-parent" to {
                RewardsContent(RewardsStates.parentState(), rememberSnackbarHostState(), RewardsScreenActions())
            },
            "9.5-points-history" to {
                PointsHistoryContent(RewardsStates.historyState(), rememberSnackbarHostState(), PointsHistoryActions())
            },
            "9.5-points-adjust" to {
                PointsHistoryContent(RewardsStates.historyState(), rememberSnackbarHostState(), PointsHistoryActions())
                AdjustPointsSheetContent(
                    state = rememberBottomSheetState(BottomSheetValue.Expanded),
                    memberName = "Ola",
                    onAdjust = { _, _ -> },
                    onDismiss = {},
                )
            },
            "9.5-manage-rewards" to {
                ManageRewardsContent(RewardsStates.parentState(), rememberSnackbarHostState(), ManageRewardsActions())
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
                            CalendarStates.Host(mode) {
                                Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene() }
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
