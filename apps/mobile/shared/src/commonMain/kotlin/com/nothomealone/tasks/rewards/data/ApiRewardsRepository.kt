package com.nothomealone.tasks.rewards.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AdjustPointsRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.Page
import com.nothomealone.data.cache.PagedQuery
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.updateAndGet

class ApiRewardsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : RewardsRepository {
    /** Each member's history, a page at a time, by member: loading it again loads as many pages as were loaded. */
    private val histories = MutableStateFlow<Map<String, PagedQuery<PointsEntry, PointsHistory>>>(emptyMap())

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

    override fun pointsHistory(memberId: String): Flow<LoadState<PointsHistory>> = history(memberId).state

    override suspend fun loadMorePointsHistory(memberId: String) = history(memberId).loadMore()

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

    private fun history(memberId: String): PagedQuery<PointsEntry, PointsHistory> {
        histories.value[memberId]?.let { return it }
        val created =
            PagedQuery<PointsEntry, PointsHistory>(
                queryCache,
                RewardsQueries.history(memberId),
                fetchPage = { cursor ->
                    val page = api().getPointsHistory(memberId, cursor).body()
                    Page(page.propertyEntries.map { it.toPointsEntry() }, page.nextCursor)
                },
                present = ::PointsHistory,
            )
        return histories.updateAndGet { made -> if (memberId in made) made else made + (memberId to created) }.getValue(memberId)
    }

    private fun api(): DefaultApi = signedInApi.api()
}
