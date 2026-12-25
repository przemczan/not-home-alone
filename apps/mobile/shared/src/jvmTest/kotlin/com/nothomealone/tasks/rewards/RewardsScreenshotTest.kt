package com.nothomealone.tasks.rewards

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.mainTabs
import com.nothomealone.tasks.rewards.ui.PointsFields
import com.nothomealone.tasks.rewards.ui.PointsHistoryActions
import com.nothomealone.tasks.rewards.ui.PointsHistoryContent
import com.nothomealone.tasks.rewards.ui.PointsHistoryUiState
import com.nothomealone.tasks.rewards.ui.PointsPanels
import com.nothomealone.tasks.rewards.ui.RewardFields
import com.nothomealone.tasks.rewards.ui.RewardsContent
import com.nothomealone.tasks.rewards.ui.RewardsPanel
import com.nothomealone.tasks.rewards.ui.RewardsPanels
import com.nothomealone.tasks.rewards.ui.RewardsScreenActions
import com.nothomealone.tasks.rewards.ui.RewardsUiState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Rewards as Anna, a Parent, and as Ola, with what opens from its dock and its states, and Ola's points history, in
 * light and dark, on a 360 × 780 dp phone, as `screenshots/screens/9.5-<name>-<light|dark>.png`, with
 * [RewardsStates]' family.
 */
@OptIn(ExperimentalTestApi::class)
class RewardsScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun rewards(
        uiState: RewardsUiState,
        panel: RewardsPanel? = null,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) { RewardsContent(uiState, RewardsScreenActions(), panels = RewardsPanels(panel)) }

    private fun history(
        uiState: PointsHistoryUiState,
        panels: PointsPanels = PointsPanels(),
        fontScale: Float = 1f,
    ) = Scene(fontScale) { PointsHistoryContent(uiState, PointsHistoryActions(), panels = panels) }

    private val parent = RewardsStates.parentState()
    private val child = RewardsStates.childState()
    private val laterForm get() = RewardsPanel.Form(RewardFields(RewardsStates.later))

    private val scenes: Map<String, Scene> =
        mapOf(
            "rewards-parent" to rewards(parent),
            "rewards-parent-text-200" to rewards(parent, fontScale = 2f),
            "rewards-busy" to rewards(RewardsStates.busyState()),
            "rewards-empty" to rewards(RewardsStates.parentState(rewards = emptyList(), purchases = emptyList())),
            "rewards-loading" to rewards(parent.copy(loaded = LoadState.Loading), act = { mainClock.advanceTimeBy(400) }),
            "rewards-offline" to rewards(parent.copy(around = parent.around.copy(offline = true))),
            "rewards-could-not-load" to rewards(parent.copy(loaded = LoadState.Error(IOException("No route")))),
            "rewards-options" to rewards(parent, act = { onNode(hasContentDescription("More options")).performClick() }),
            "rewards-find" to rewards(parent, act = { onNode(hasSetTextAction()).performTextInput("fi") }),
            "rewards-purchase" to rewards(parent, RewardsPanel.Handover("cinema")),
            "rewards-purchase-text-200" to rewards(parent, RewardsPanel.Handover("cinema"), fontScale = 2f),
            "rewards-turn-down" to rewards(parent, RewardsPanel.TurnDown("cinema")),
            "rewards-reward" to rewards(parent, laterForm),
            "rewards-reward-text-200" to rewards(parent, laterForm, fontScale = 2f),
            "rewards-reward-options" to rewards(parent, RewardsPanel.FormOptions(laterForm)),
            "rewards-new-wrong" to
                rewards(parent, RewardsPanel.Form(RewardFields()), act = { onNode(hasTestTag("reward-form-save")).performClick() }),
            "rewards-change-points" to rewards(parent, RewardsPanel.Points(PointsFields(RewardsStates.OLA))),
            "rewards-child" to rewards(child),
            "rewards-child-text-200" to rewards(child, fontScale = 2f),
            "rewards-child-empty" to rewards(RewardsStates.childState(rewards = emptyList())),
            "rewards-child-buy" to rewards(child, RewardsPanel.Buy("later")),
            "rewards-child-short" to rewards(child, RewardsPanel.Short("sleepover")),
            "points-history" to history(RewardsStates.historyState()),
            "points-history-text-200" to history(RewardsStates.historyState(), fontScale = 2f),
            "points-history-empty" to history(RewardsStates.historyState(memberId = RewardsStates.JAN, entries = emptyList())),
            "points-history-whose" to history(RewardsStates.historyState(), PointsPanels().apply { whose = true }),
            "points-history-change" to
                history(RewardsStates.historyState(), PointsPanels().apply { change = PointsFields(RewardsStates.OLA) }),
            "points-history-not-available" to
                history(RewardsStates.historyState(viewer = RewardsStates.child, memberId = RewardsStates.JAN)),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/9.5-$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            CalendarStates.Host(
                                mode,
                                mainTabs(selected = "More"),
                            ) { WithFontScale(scene.fontScale) { scene.content() } }
                        }
                        waitForIdle()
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
