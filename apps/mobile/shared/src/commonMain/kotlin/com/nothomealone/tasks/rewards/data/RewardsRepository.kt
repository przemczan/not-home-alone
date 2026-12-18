package com.nothomealone.tasks.rewards.data

import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModuleKeys
import kotlinx.coroutines.flow.Flow

/**
 * Points and rewards (docs/rewards/spec.md) through the QueryCache, in memory only. A live event invalidates what
 * it makes out of date ([com.nothomealone.tasks.rewards.RewardsModuleEntry]); a change made here invalidates what
 * it changes.
 */
interface RewardsRepository {
    /** The member's own total for a Child; every member's, by display name, for a Parent. */
    val pointsTotals: Flow<LoadState<List<PointsTotal>>>

    suspend fun refreshPointsTotals()

    /** [memberId]'s points history, the pages loaded so far, newest first. */
    fun pointsHistory(memberId: String): Flow<LoadState<PointsHistory>>

    /** Loads [memberId]'s next page of [POINTS_HISTORY_PAGE_SIZE] entries onto the ones loaded. */
    suspend fun loadMorePointsHistory(memberId: String)

    suspend fun refreshPointsHistory(memberId: String)

    /** A Parent adds points to [memberId], or takes them away when [amount] is below 0, with [reason]. */
    suspend fun adjustPoints(
        memberId: String,
        amount: Int,
        reason: String,
    ): PointsEntry

    /** The active rewards by name; a Parent's list has the switched-off ones too. */
    val rewards: Flow<LoadState<List<Reward>>>

    suspend fun refreshRewards()

    suspend fun createReward(reward: NewReward): Reward

    suspend fun changeReward(
        rewardId: String,
        changes: RewardChanges,
    ): Reward

    suspend fun deleteReward(rewardId: String)

    /** Buys the reward with the member's points: waiting for a Parent for a Child, given at once for a Parent. */
    suspend fun buyReward(rewardId: String): Purchase

    /** The member's own purchases for a Child, every member's for a Parent, newest first. */
    val purchases: Flow<LoadState<List<Purchase>>>

    suspend fun refreshPurchases()

    /** A Parent hands a waiting purchase over. */
    suspend fun givePurchase(purchaseId: String): Purchase

    /** A Parent turns a waiting purchase down, giving its points back. */
    suspend fun turnDownPurchase(purchaseId: String): Purchase
}

/** The rewards' QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object RewardsQueries {
    const val ROOT = ModuleKeys.REWARDS
    const val TOTALS = "$ROOT/totals"

    /** Every member's history; [history] names one. */
    const val HISTORY = "$ROOT/history"
    const val REWARDS = "$ROOT/rewards"
    const val PURCHASES = "$ROOT/purchases"

    fun history(memberId: String): String = "$HISTORY/$memberId"
}
