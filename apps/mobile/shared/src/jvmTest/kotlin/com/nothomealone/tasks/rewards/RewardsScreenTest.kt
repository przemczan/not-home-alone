package com.nothomealone.tasks.rewards

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.ui.ManageRewardsActions
import com.nothomealone.tasks.rewards.ui.ManageRewardsContent
import com.nothomealone.tasks.rewards.ui.PointsHistoryActions
import com.nothomealone.tasks.rewards.ui.PointsHistoryContent
import com.nothomealone.tasks.rewards.ui.PointsHistoryUiState
import com.nothomealone.tasks.rewards.ui.RewardsContent
import com.nothomealone.tasks.rewards.ui.RewardsScreenActions
import com.nothomealone.tasks.rewards.ui.RewardsUiState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Rewards' own behaviour (design 9.5): Buy only on a reward the member can afford, asked first, and what a Parent
 * alone manages: everyone's totals, Mark given and Turn down, Manage rewards and changing points by hand. A Child
 * opening a Parent's screen gets design 11.14, and a screen of Rewards switched off, 11.13.
 */
@OptIn(ExperimentalTestApi::class)
class RewardsScreenTest {
    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.showRewards(
        uiState: RewardsUiState,
        actions: RewardsScreenActions = RewardsScreenActions(),
    ) {
        setContent { CalendarStates.Host { RewardsContent(uiState = uiState, snackbar = rememberSnackbarHostState(), actions = actions) } }
        waitForIdle()
    }

    @Test
    fun aChildBuysOnlyWhatTheyCanAffordOnceAsked() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            val bought = mutableListOf<Reward>()
            showRewards(RewardsStates.childState(), RewardsScreenActions(onBuy = { bought += it }))

            // 45 points: the film and staying up later, not the ice-cream trip or the sleepover.
            onNode(hasTestTag("reward-buy-film")).assertExists()
            onNode(hasTestTag("reward-buy-later")).assertExists()
            onNode(hasTestTag("reward-buy-ice-cream")).assertDoesNotExist()
            onNode(hasTestTag("reward-buy-sleepover")).assertDoesNotExist()
            onNode(hasText("50 points · 5 more points needed")).assertExists()
            onNode(hasText("120 points · 75 more points needed")).assertExists()

            onNode(hasTestTag("reward-buy-film")).performClick()
            waitFor(hasText("Buy Pick Friday's film?") and isHeading())
            onNode(button("Buy for 30 points")).performClick()
            waitForIdle()

            assertEquals(listOf(RewardsStates.film), bought)
        }

    @Test
    fun aChildSeesTheirTotalWithThePointsWaitingAndNothingToManage() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showRewards(RewardsStates.childState())

            onNode(hasTestTag("rewards-total")).assertExists()
            onNode(hasText("10 waiting for approval")).assertExists()
            onNode(hasText("My purchases".uppercase())).assertExists()
            onNode(hasTestTag("rewards-totals")).assertDoesNotExist()
            onNode(hasTestTag("rewards-menu")).assertDoesNotExist()
            onNode(hasText("Waiting to hand over".uppercase())).assertDoesNotExist()
            onNode(button("Mark given")).assertDoesNotExist()
            onNode(button("Turn down")).assertDoesNotExist()
        }

    @Test
    fun aParentSeesEveryonesTotalsAndHandsPurchasesOver() =
        runDesktopComposeUiTest(width = 360, height = 1800) {
            val histories = mutableListOf<String?>()
            val given = mutableListOf<Purchase>()
            val turnedDown = mutableListOf<Pair<Purchase, String>>()
            var managing = 0
            showRewards(
                RewardsStates.parentState(),
                RewardsScreenActions(
                    onOpenHistory = { histories += it },
                    onGive = { given += it },
                    onTurnDown = { purchase, buyer -> turnedDown += purchase to buyer },
                    onManage = { managing++ },
                ),
            )

            onNode(hasTestTag("rewards-total")).assertDoesNotExist()
            onNode(hasTestTag("rewards-total-${RewardsStates.OLA}")).performClick()
            onNode(hasTestTag("rewards-history")).performClick()
            assertEquals(listOf(RewardsStates.OLA, null), histories)

            // The switched-off reward shows to a Parent, marked as off.
            onNode(hasTestTag("reward-dessert")).assertExists()
            onNode(hasText("Off")).assertExists()

            onNode(hasTestTag("purchase-give-screen-time")).performClick()
            waitFor(hasText("Mark the reward given?") and isHeading())
            onNode(button("Mark given") and !hasTestTag("purchase-give-screen-time") and !hasTestTag("purchase-give-cinema")).performClick()
            waitForIdle()
            assertEquals(listOf(RewardsStates.screenTime), given)

            onNode(hasTestTag("purchase-turn-down-cinema")).performClick()
            waitFor(hasText("Turn down the purchase?") and isHeading())
            onNode(hasText("Jan gets the 60 points back. It can't be changed later.")).assertExists()
            onNode(button("Turn down") and !hasTestTag("purchase-turn-down-cinema") and !hasTestTag("purchase-turn-down-screen-time"))
                .performClick()
            waitForIdle()
            assertEquals(listOf(RewardsStates.cinema to "Jan"), turnedDown)

            onNode(hasRole(Role.Button) and hasContentDescription("More options")).performClick()
            waitFor(hasText("Manage rewards"))
            onNode(hasText("Manage rewards")).performClick()
            waitForIdle()
            assertEquals(1, managing)
        }

    @Test
    fun rewardsSwitchedOffWhileOpenSaysSo() =
        runDesktopComposeUiTest {
            showRewards(RewardsStates.childState().copy(switchedOff = true))

            onNode(hasText("Rewards is switched off") and isHeading()).assertExists()
            onNode(hasTestTag("rewards-list")).assertDoesNotExist()
        }

    private fun ComposeUiTest.showHistory(
        uiState: PointsHistoryUiState,
        actions: PointsHistoryActions = PointsHistoryActions(),
    ) {
        setContent {
            CalendarStates.Host {
                PointsHistoryContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    actions = actions,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun eachChangeShowsWhatItWasForAndItsSignedPoints() =
        runDesktopComposeUiTest(width = 360, height = 1600) {
            showHistory(RewardsStates.historyState())

            onNode(hasTestTag("points-entry-e1") and hasText("Tidy your room") and hasText("+10 points")).assertExists()
            onNode(hasTestTag("points-entry-e2") and hasText("Left the bike in the rain") and hasText("-5 points")).assertExists()
            onNode(hasTestTag("points-entry-e3") and hasText("Extra screen time")).assertExists()
            onNode(hasText("Ola", substring = false)).assertExists()
        }

    @Test
    fun aParentAddsOrTakesAwayPointsWithAReason() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val adjusted = mutableListOf<Pair<Int, String>>()
            showHistory(RewardsStates.historyState(), PointsHistoryActions(onAdjust = { amount, reason -> adjusted += amount to reason }))

            onNode(hasTestTag("rewards-adjust")).performClick()
            waitFor(hasTestTag("rewards-adjust-save"))
            onNode(hasTestTag("rewards-adjust-save")).performClick()
            waitFor(hasText("Enter a whole number from 1 to 1000."))
            onNode(hasText("Say why the points change.")).assertExists()

            onNode(hasText("Take away") and hasRole(Role.RadioButton)).performClick()
            onNode(hasTestTag("rewards-adjust-amount")).performTextInput("5")
            onNode(hasTestTag("rewards-adjust-reason")).performTextInput("  Left the bike in the rain ")
            waitFor(button("Take away 5 points"))
            onNode(hasTestTag("rewards-adjust-save")).performClick()
            waitForIdle()

            assertEquals(listOf(-5 to "Left the bike in the rain"), adjusted)
        }

    @Test
    fun aChildSeesTheirOwnHistoryWithNoChangesByHand() =
        runDesktopComposeUiTest {
            showHistory(RewardsStates.historyState(viewer = RewardsStates.child))

            onNode(hasTestTag("points-entry-e1")).assertExists()
            onNode(hasTestTag("rewards-adjust")).assertDoesNotExist()
        }

    @Test
    fun aChildOpeningAnotherMembersHistoryGetsNotAvailable() =
        runDesktopComposeUiTest {
            showHistory(RewardsStates.historyState(viewer = RewardsStates.child, memberId = RewardsStates.JAN))

            onNode(hasText("Not available") and isHeading()).assertExists()
            onNode(hasTestTag("rewards-history-list")).assertDoesNotExist()
        }

    private fun ComposeUiTest.showManage(
        uiState: RewardsUiState,
        actions: ManageRewardsActions = ManageRewardsActions(),
    ) {
        setContent {
            CalendarStates.Host {
                ManageRewardsContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    actions = actions,
                )
            }
        }
        waitForIdle()
    }

    @Test
    fun aParentMakesARewardOnceItsFieldsAreRight() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val made = mutableListOf<NewReward>()
            showManage(RewardsStates.parentState(), ManageRewardsActions(onCreate = { made += it }))

            onNode(hasTestTag("managed-reward-dessert") and hasText("Off")).assertExists()
            onNode(hasTestTag("rewards-new")).performClick()
            waitFor(hasTestTag("reward-form-save"))
            onNode(hasTestTag("reward-form-save")).performClick()
            waitFor(hasText("Enter the reward's name."))
            onNode(hasText("Enter a whole number from 1 to 10000.")).assertExists()

            onNode(hasTestTag("reward-form-name")).performTextInput(" Pizza night ")
            onNode(hasTestTag("reward-form-cost")).performTextInput("80")
            onNode(hasTestTag("reward-form-save")).performClick()
            waitForIdle()

            assertEquals(listOf(NewReward("Pizza night", "", 80)), made)
        }

    @Test
    fun aParentSwitchesARewardOffFromItsMenu() =
        runDesktopComposeUiTest(width = 360, height = 1200) {
            val switched = mutableListOf<Pair<Reward, Boolean>>()
            showManage(RewardsStates.parentState(), ManageRewardsActions(onSwitch = { reward, active -> switched += reward to active }))

            onNode(hasTestTag("reward-menu-film")).performClick()
            waitFor(hasText("Switch off"))
            onNode(hasText("Switch off")).performClick()
            waitForIdle()

            assertEquals(listOf(RewardsStates.film to false), switched)
        }

    @Test
    fun aChildOpeningManageRewardsGetsNotAvailable() =
        runDesktopComposeUiTest {
            showManage(RewardsStates.childState())

            onNode(hasText("Not available") and isHeading()).assertExists()
            onNode(hasTestTag("rewards-new")).assertDoesNotExist()
        }
}
