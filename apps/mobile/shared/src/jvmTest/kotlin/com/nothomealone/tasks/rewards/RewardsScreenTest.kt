package com.nothomealone.tasks.rewards

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.ui.NEW_REWARD
import com.nothomealone.tasks.rewards.ui.PointsHistoryActions
import com.nothomealone.tasks.rewards.ui.PointsHistoryContent
import com.nothomealone.tasks.rewards.ui.PointsHistoryUiState
import com.nothomealone.tasks.rewards.ui.RewardsAnswer
import com.nothomealone.tasks.rewards.ui.RewardsContent
import com.nothomealone.tasks.rewards.ui.RewardsNotice
import com.nothomealone.tasks.rewards.ui.RewardsPanels
import com.nothomealone.tasks.rewards.ui.RewardsScreenActions
import com.nothomealone.tasks.rewards.ui.RewardsUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/**
 * Rewards' own behaviour: a Child buys what they can afford and sees what the rest needs; a Parent hands purchases
 * over, manages the rewards and changes points, all from the dock. What can't be undone asks first.
 */
@OptIn(ExperimentalTestApi::class)
class RewardsScreenTest {
    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    /** The row [tag] is there and says each of [texts]. */
    private fun ComposeUiTest.onRow(
        tag: String,
        vararg texts: String,
    ) = texts.forEach { onNode(hasText(it) and hasAnyAncestor(hasTestTag(tag)), useUnmergedTree = true).assertExists() }

    private fun ComposeUiTest.showRewards(
        uiState: RewardsUiState,
        actions: RewardsScreenActions = RewardsScreenActions(),
        panels: RewardsPanels = RewardsPanels(),
    ) {
        setContent { CalendarStates.Host { RewardsContent(uiState = uiState, actions = actions, panels = panels) } }
        waitForIdle()
    }

    private fun ComposeUiTest.showHistory(
        uiState: PointsHistoryUiState,
        actions: PointsHistoryActions = PointsHistoryActions(),
    ) {
        setContent { CalendarStates.Host { PointsHistoryContent(uiState = uiState, actions = actions) } }
        waitForIdle()
    }

    private fun ComposeUiTest.openOptions() = onNode(hasContentDescription("More options")).performClick()

    @Test
    fun aChildBuysWhatTheyCanAffordAndSeesWhatTheRestNeeds() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val did = mutableListOf<String>()
            showRewards(
                RewardsStates.childState(),
                RewardsScreenActions(onBuy = { did += "buy ${it.id}" }, onSeeTasks = { did += "tasks" }),
            )

            onNode(hasText("10 more points on the way")).assertExists()
            onRow("reward-ice-cream", "5 more points needed")
            onNode(hasContentDescription("More options")).assertDoesNotExist()

            onNode(hasTestTag("reward-film")).performClick()
            waitFor(hasText("so you have 15 left. If a Parent turns it down", substring = true))
            onNode(button("Buy for 30 points")).performClick()
            waitForIdle()
            onNode(hasContentDescription("Close")).performClick()
            waitForIdle()

            onNode(hasTestTag("reward-sleepover")).performClick()
            waitFor(hasText("45 of 120 points"))
            onNode(button("See your tasks")).performClick()
            waitForIdle()
            assertEquals(listOf("buy film", "tasks"), did)
        }

    @Test
    fun aParentHandsAPurchaseOverOrTurnsItDownOnceAsked() =
        runDesktopComposeUiTest(width = 360, height = 1800) {
            val did = mutableListOf<String>()
            showRewards(
                RewardsStates.parentState(),
                RewardsScreenActions(
                    onGive = { purchase, buyer -> did += "give ${purchase.id} to $buyer" },
                    onTurnDown = { purchase, buyer -> did += "turn down ${purchase.id} of $buyer" },
                ),
            )

            onNode(hasText("2 to hand over")).assertExists()
            onRow("purchase-cinema", "Jan · bought Sat 11:00")
            onRow("rewards-total-${RewardsStates.OLA}", "10 more to approve")

            onNode(hasTestTag("purchase-cinema")).performClick()
            waitFor(button("Mark as given"))
            onNode(button("Mark as given")).performClick()
            onNode(button("Turn it down")).performClick()
            waitFor(hasText("Turn down Trip to the cinema?") and isHeading())
            onNode(hasText("Jan gets the 60 points back", substring = true)).assertExists()
            assertEquals(listOf("give cinema to Jan"), did)

            onNode(button("Turn it down")).performClick()
            waitForIdle()
            assertEquals("turn down cinema of Jan", did.last())
        }

    @Test
    fun aRewardOpensReadyToChangeAndIsDeletedOnceAsked() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val changed = mutableListOf<RewardChanges>()
            val deleted = mutableListOf<String>()
            showRewards(
                RewardsStates.parentState(),
                RewardsScreenActions(onChange = { _, changes -> changed += changes }, onDelete = { deleted += it.id }),
            )

            onRow("reward-dessert", "Off · nobody can buy it")
            onNode(hasTestTag("reward-film")).performClick()
            waitFor(hasTestTag("reward-form-cost"))
            onNode(hasTestTag("reward-form-cost")).performTextReplacement("35")
            onNode(hasTestTag("reward-form-active")).performClick()
            onNode(button("Save the reward")).performClick()
            waitForIdle()
            assertEquals(listOf(RewardChanges(cost = 35, active = false)), changed)

            openOptions()
            waitFor(hasTestTag("reward-delete"))
            onNode(hasTestTag("reward-delete")).performClick()
            waitFor(hasText("Delete Pick Friday's film?") and isHeading())
            assertEquals(emptyList(), deleted)
            onNode(button("Delete the reward")).performClick()
            waitForIdle()
            assertEquals(listOf("film"), deleted)
        }

    @Test
    fun aNameTypedInTheDockStartsANewRewardWhichSaysWhatItMisses() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val made = mutableListOf<NewReward>()
            val panels = RewardsPanels()
            showRewards(RewardsStates.parentState(), RewardsScreenActions(onCreate = { made += it }), panels)

            onNode(hasSetTextAction()).performTextInput("fi")
            waitFor(hasTestTag("reward-found-film"))
            onNode(hasTestTag("rewards-add-typed")).performClick()
            waitFor(button("Add the reward"))
            onNode(button("Add the reward")).performClick()
            waitFor(hasText("Enter a whole number from 1 to 10000."))

            onNode(hasTestTag("reward-form-name")).performTextReplacement(" Pizza night ")
            onNode(hasTestTag("reward-form-cost")).performTextInput("80")
            onNode(hasContentDescription("Pizza")).performScrollTo().performClick()
            onNode(button("Add the reward")).performClick()
            waitForIdle()
            assertEquals(listOf(NewReward("Pizza night", "", 80, "🍕")), made)

            // The form waits for the answer, so a failure keeps what was typed.
            onNode(hasTestTag("reward-form-name")).assertExists()
            runOnIdle { panels.done(RewardsAnswer(NEW_REWARD, RewardsNotice.Added("Pizza night"))) }
            assertNull(panels.open)
        }

    @Test
    fun aParentChangesAnyonesPointsFromTheOptions() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val changed = mutableListOf<Triple<String, Int, String>>()
            showRewards(
                RewardsStates.parentState(),
                RewardsScreenActions(onChangePoints = { member, amount, reason -> changed += Triple(member.memberId, amount, reason) }),
            )

            openOptions()
            waitFor(hasTestTag("rewards-change-points"))
            onNode(hasTestTag("rewards-change-points")).performClick()
            // The Children come first.
            waitFor(button("Add points for Ola"))
            onNode(button("Add points for Ola")).performClick()
            waitFor(hasText("Enter a whole number from 1 to 1000."))
            onNode(hasText("Say why the points change.")).assertExists()

            onNode(hasTestTag("points-change-for-${RewardsStates.JAN}")).performClick()
            onNode(hasText("Take away") and hasRole(Role.RadioButton)).performClick()
            onNode(hasTestTag("points-change-amount")).performTextInput("5")
            onNode(hasTestTag("points-change-reason")).performTextInput("  Left the bike in the rain ")
            waitFor(button("Take 5 points from Jan"))
            onNode(button("Take 5 points from Jan")).performClick()
            waitForIdle()
            assertEquals(listOf(Triple(RewardsStates.JAN, -5, "Left the bike in the rain")), changed)
        }

    @Test
    fun offlineAPurchaseCanBeReadButNotAnswered() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val state = RewardsStates.parentState()
            showRewards(state.copy(around = state.around.copy(offline = true)))

            onNode(hasText("Offline · as of 12:00")).assertExists()
            onNode(hasTestTag("purchase-cinema")).performClick()
            waitFor(hasText("You need a connection for this."))
            onNode(button("Mark as given")).assertIsNotEnabled()
            onNode(button("Turn it down")).assertDoesNotExist()
        }

    @Test
    fun rewardsSwitchedOffWhileOpenSaysSo() =
        runDesktopComposeUiTest {
            val state = RewardsStates.childState()
            showRewards(state.copy(around = state.around.copy(switchedOff = true)))

            onNode(hasText("Rewards is switched off") and isHeading()).assertExists()
            onNode(hasTestTag("reward-film")).assertDoesNotExist()
        }

    @Test
    fun theHistorySaysWhoDidWhatByDayAndAParentPicksWhose() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val picked = mutableListOf<String>()
            showHistory(RewardsStates.historyState(), PointsHistoryActions(onPickMember = { picked += it }))

            onNode(hasText("45 points · 10 more to approve")).assertExists()
            onNode(hasText("Today") and isHeading()).assertExists()
            onNode(hasText("Friday 18 December") and isHeading()).assertExists()
            onRow("points-entry-e1", "Approved by Anna, 09:05", "+10")
            onRow("points-entry-e2", "Taken away by Anna, 10:00", "\u22125")
            onRow("points-entry-e3", "Bought, 16:00")

            openOptions()
            waitFor(hasTestTag("points-of-${RewardsStates.JAN}"))
            onNode(hasTestTag("points-of-${RewardsStates.JAN}")).performClick()
            waitForIdle()
            assertEquals(listOf(RewardsStates.JAN), picked)
        }

    @Test
    fun aChildSeesTheirOwnHistoryAndNobodyElses() {
        runDesktopComposeUiTest {
            showHistory(RewardsStates.historyState(viewer = RewardsStates.child))

            onNode(hasText("Your points") and isHeading()).assertExists()
            onNode(hasTestTag("points-entry-e1")).assertExists()
            onNode(hasTestTag("points-change")).assertDoesNotExist()
        }
        runDesktopComposeUiTest {
            showHistory(RewardsStates.historyState(viewer = RewardsStates.child, memberId = RewardsStates.JAN))

            onNode(hasText("This isn't open to you") and isHeading()).assertExists()
            onNode(hasTestTag("points-history")).assertDoesNotExist()
        }
    }
}
