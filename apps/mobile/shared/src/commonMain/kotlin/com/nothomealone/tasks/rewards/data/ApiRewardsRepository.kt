package com.nothomealone.tasks.rewards.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AdjustPointsRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class ApiRewardsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : RewardsRepository {
    /**
     * Each member's history pages loaded so far, with where the next one starts: the cache keeps only the
     * [PointsHistory], and loading a history again, as a refresh or an invalidation does, starts at its first page.
     */
    private val histories = mutableMapOf<String, HistoryPages>()
    private val historiesMutex = Mutex()

    // Made once, so screens collecting them again share one load.
    override val pointsTotals: Flow<LoadState<List<PointsTotal>>> =
        queryCache.observe(RewardsQueries.TOTALS) {
            api()
                .listPointsTotals()
                .body()
                .totals
                .mapNotNull { it.toPointsTotal() }
        }

    override suspend fun refreshPointsTotals() = queryCache.refresh(RewardsQueries.TOTALS)

    override fun pointsHistory(memberId: String): Flow<LoadState<PointsHistory>> =
        queryCache.observe(RewardsQueries.history(memberId)) {
            val page = api().getPointsHistory(memberId).body()
            val pages = HistoryPages(page.propertyEntries.map { it.toPointsEntry() }, page.nextCursor)
            historiesMutex.withLock { histories[memberId] = pages }
            pages.toHistory()
        }

    override suspend fun loadMorePointsHistory(memberId: String) =
        historiesMutex.withLock {
            val current = histories[memberId] ?: return@withLock
            val cursor = current.nextCursor ?: return@withLock
            val page = api().getPointsHistory(memberId, cursor).body()
            // Loaded again meanwhile, from its first page: this page belongs to the history it replaced.
            if (histories[memberId] !== current) return@withLock
            val pages = HistoryPages(current.entries + page.propertyEntries.map { it.toPointsEntry() }, page.nextCursor)
            histories[memberId] = pages
            queryCache.put(RewardsQueries.history(memberId), pages.toHistory())
        }

    override suspend fun refreshPointsHistory(memberId: String) = queryCache.refresh(RewardsQueries.history(memberId))

    override suspend fun adjustPoints(
        memberId: String,
        amount: Int,
        reason: String,
    ): PointsEntry {
        val entry = api().adjustPoints(memberId, AdjustPointsRequest(amount, reason)).body().toPointsEntry()
        pointsChanged(memberId)
        return entry
    }

    override val rewards: Flow<LoadState<List<Reward>>> =
        queryCache.observe(RewardsQueries.REWARDS) {
            api()
                .listRewards()
                .body()
                .rewards
                .map { it.toReward() }
        }

    override suspend fun refreshRewards() = queryCache.refresh(RewardsQueries.REWARDS)

    override suspend fun createReward(reward: NewReward): Reward {
        val created = api().createReward(reward.toRequest()).body().toReward()
        queryCache.invalidate(RewardsQueries.REWARDS)
        return created
    }

    override suspend fun changeReward(
        rewardId: String,
        changes: RewardChanges,
    ): Reward {
        val changed = api().changeReward(rewardId, changes.toRequest()).body().toReward()
        queryCache.invalidate(RewardsQueries.REWARDS)
        return changed
    }

    override suspend fun deleteReward(rewardId: String) {
        api().deleteReward(rewardId)
        queryCache.invalidate(RewardsQueries.REWARDS)
    }

    override suspend fun buyReward(rewardId: String): Purchase {
        val purchase = api().buyReward(rewardId).body().toPurchase()
        purchaseChanged(purchase)
        return purchase
    }

    override val purchases: Flow<LoadState<List<Purchase>>> =
        queryCache.observe(RewardsQueries.PURCHASES) {
            api()
                .listPurchases()
                .body()
                .purchases
                .map { it.toPurchase() }
        }

    override suspend fun refreshPurchases() = queryCache.refresh(RewardsQueries.PURCHASES)

    override suspend fun givePurchase(purchaseId: String): Purchase {
        val purchase = api().givePurchase(purchaseId).body().toPurchase()
        queryCache.invalidate(RewardsQueries.PURCHASES)
        return purchase
    }

    override suspend fun turnDownPurchase(purchaseId: String): Purchase {
        val purchase = api().turnDownPurchase(purchaseId).body().toPurchase()
        // Its points go back to the buyer.
        purchaseChanged(purchase)
        return purchase
    }

    /** A purchase bought or turned down moved its buyer's points too. */
    private fun purchaseChanged(purchase: Purchase) {
        queryCache.invalidate(RewardsQueries.PURCHASES)
        pointsChanged(purchase.memberId)
    }

    private fun pointsChanged(memberId: String) {
        queryCache.invalidate(RewardsQueries.TOTALS)
        queryCache.invalidate(RewardsQueries.history(memberId))
    }

    private fun api(): DefaultApi = signedInApi.api()
}

private data class HistoryPages(
    val entries: List<PointsEntry>,
    val nextCursor: String?,
) {
    fun toHistory(): PointsHistory = PointsHistory(entries, hasMore = nextCursor != null)
}
