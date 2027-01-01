package com.nothomealone.tasks.rewards.data

import com.nothomealone.tasks.ME
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.task
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

class RewardsRulesTest {
    @Test
    fun aRewardIsAffordableOnceTheTotalReachesItsCost() {
        assertTrue(canAfford(total = 30, cost = 30))
        assertTrue(canAfford(total = 45, cost = 30))
        assertFalse(canAfford(total = 45, cost = 50))
        // A total below 0, after an undo, affords nothing.
        assertFalse(canAfford(total = -5, cost = 1))
    }

    @Test
    fun theMissingPointsAreWhatTheCostIsAboveTheTotal() {
        assertEquals(5, pointsMissing(total = 45, cost = 50))
        assertEquals(75, pointsMissing(total = 45, cost = 120))
        assertEquals(15, pointsMissing(total = -5, cost = 10))
        assertEquals(0, pointsMissing(total = 45, cost = 30))
    }

    @Test
    fun thePointsToApproveAreOfWhoGetsThemNotOfWhoMarkedTheTaskDone() {
        val waiting = waitingTask("room", points = 10, pointsMemberId = ME)
        val tasks =
            listOf(
                waiting,
                waitingTask("dishes", points = 5, pointsMemberId = ME),
                // Given to someone else, so theirs, though ME marked it done.
                waitingTask("bins", points = 20, pointsMemberId = OTHER).copy(doneBy = ME),
                task(id = "open", points = 8),
                task(id = "done", points = 7, status = TaskStatus.Done, pointsAdded = 7),
            )

        assertEquals(mapOf(ME to 15, OTHER to 20), pointsToApprove(tasks))
        assertEquals(emptyMap(), pointsToApprove(emptyList()))
    }

    @Test
    fun aParentAnswersTheOtherMembersWaitingPurchasesOnly() {
        val olas = purchase("olas", memberId = OTHER)
        val purchases =
            listOf(
                olas,
                // The Parent's own, still listed as waiting, and one already given.
                purchase("own", memberId = ME),
                purchase("given", memberId = OTHER, status = PurchaseStatus.Given),
            )

        assertEquals(listOf(olas), purchasesToAnswer(ME, purchases))
    }

    @Test
    fun aRewardNeedsANameOnceTrimmedAndAWholeCostFromOneToTenThousand() {
        assertEquals(setOf(RewardProblem.NameMissing, RewardProblem.CostInvalid), RewardDraft.Empty.problems)
        assertEquals(setOf(RewardProblem.NameMissing), RewardDraft("   ", "", "30").problems)
        assertEquals(setOf(RewardProblem.NameMissing), RewardDraft("a".repeat(REWARD_NAME_MAX_LENGTH + 1), "", "30").problems)
        listOf("0", "10001", "1.5", "-3", "abc", "99999999999").forEach { cost ->
            assertEquals(setOf(RewardProblem.CostInvalid), RewardDraft("Film night", "", cost).problems, cost)
        }

        assertEquals(
            NewReward("Film night", "Pick Friday's film", 30),
            RewardDraft("  Film night ", " Pick Friday's film ", " 30 ").toNewReward(),
        )
        assertEquals(
            NewReward("a".repeat(REWARD_NAME_MAX_LENGTH), "", REWARD_COST_MAX),
            RewardDraft("a".repeat(80), "", "10000").toNewReward(),
        )
        assertNull(RewardDraft("Film night", "a".repeat(REWARD_DESCRIPTION_MAX_LENGTH + 1), "30").toNewReward())
    }

    @Test
    fun anEditSendsOnlyWhatChanged() {
        val reward = Reward("r1", "Film night", "Pick Friday's film", 30, active = true)

        assertEquals(RewardChanges(), RewardDraft.of(reward).changesFrom(reward))
        assertEquals(RewardChanges(cost = 40), RewardDraft.of(reward).copy(cost = "40").changesFrom(reward))
        assertEquals(RewardChanges(name = "Film", description = ""), RewardDraft("Film", "", "30").changesFrom(reward))
        assertEquals(RewardChanges(emoji = "🎬"), RewardDraft.of(reward).copy(emoji = "🎬").changesFrom(reward))
        val film = reward.copy(emoji = "🎬")
        assertEquals(RewardChanges(emoji = ""), RewardDraft.of(film).copy(emoji = "").changesFrom(film))
        assertNull(RewardDraft("", "", "30").changesFrom(reward))
    }

    @Test
    fun aChangeByHandNeedsAnAmountFromOneToAThousandAndAReason() {
        assertEquals(setOf(AdjustProblem.AmountInvalid, AdjustProblem.ReasonMissing), AdjustDraft().problems)
        assertEquals(setOf(AdjustProblem.ReasonMissing), AdjustDraft(amount = "10", reason = "  ").problems)
        assertEquals(
            setOf(AdjustProblem.ReasonMissing),
            AdjustDraft(amount = "10", reason = "a".repeat(POINTS_REASON_MAX_LENGTH + 1)).problems,
        )
        listOf("0", "1001", "", "2.5", "-4").forEach { amount ->
            assertEquals(setOf(AdjustProblem.AmountInvalid), AdjustDraft(amount = amount, reason = "Helped").problems, amount)
        }

        val added = AdjustDraft(AdjustDirection.Add, " 1000 ", " Helped with the shopping ")
        assertTrue(added.problems.isEmpty())
        assertEquals(POINTS_ADJUSTMENT_MAX, added.signedAmount)
        assertEquals("Helped with the shopping", added.trimmedReason)
        assertEquals(-1000, added.copy(direction = AdjustDirection.TakeAway).signedAmount)
        assertEquals(-1, AdjustDraft(AdjustDirection.TakeAway, "1", "a".repeat(POINTS_REASON_MAX_LENGTH)).signedAmount)
        assertNull(AdjustDraft(amount = "0").signedAmount)
    }

    private fun waitingTask(
        id: String,
        points: Int,
        pointsMemberId: String,
    ) = task(id = id, points = points, status = TaskStatus.WaitingForApproval).copy(pointsMemberId = pointsMemberId)

    private fun purchase(
        id: String,
        memberId: String,
        status: PurchaseStatus = PurchaseStatus.Waiting,
    ) = Purchase(id, "r1", "Pick Friday's film", 30, memberId, status, Instant.parse("2026-12-12T10:00:00Z"), null, null)
}
