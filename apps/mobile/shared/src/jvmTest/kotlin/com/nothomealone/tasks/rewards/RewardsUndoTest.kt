package com.nothomealone.tasks.rewards

import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.PointsEntry
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.ui.RewardsAnswer
import com.nothomealone.tasks.rewards.ui.RewardsAround
import com.nothomealone.tasks.rewards.ui.RewardsNotice
import com.nothomealone.tasks.rewards.ui.RewardsViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** What Undo sends for each change that can be taken back. */
@OptIn(ExperimentalCoroutinesApi::class)
class RewardsUndoTest {
    private val repository = RecordingRewardsRepository()
    private val viewModel by lazy {
        val members =
            object : MembersRepository {
                override val members: Flow<LoadState<List<Member>>> = emptyFlow()
            }
        RewardsViewModel(repository, FakeTasksRepository(), members, flowOf(RewardsAround()))
    }

    @BeforeTest
    fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @AfterTest
    fun resetMain() = Dispatchers.resetMain()

    /** The calls the act and then its Undo made. */
    private fun undone(act: RewardsViewModel.() -> Unit): List<String> =
        runBlocking {
            withTimeout(5_000) {
                viewModel.act()
                val first = repository.calls.receive()
                assertNotNull(answer().onUndo).invoke()
                listOf(first, repository.calls.receive())
            }
        }

    private suspend fun answer(): RewardsAnswer = viewModel.answers.first()

    @Test
    fun aChangedRewardGoesBackToWhatItWas() =
        assertEquals(
            listOf("change film ${RewardChanges(cost = 35, active = false)}", "change film ${RewardChanges(cost = 30, active = true)}"),
            undone { change(RewardsStates.film, RewardChanges(cost = 35, active = false)) },
        )

    @Test
    fun aNewRewardIsDeleted() =
        assertEquals(listOf("create Pizza night", "delete made"), undone { create(NewReward("Pizza night", "", 80)) })

    @Test
    fun pointsGetTheOppositeChangeWithItsReason() =
        assertEquals(
            listOf("points m2 -5 Bike in the rain", "points m2 5 Undone: Bike in the rain"),
            undone { changePoints(RewardsStates.olaTotal, -5, "Bike in the rain") },
        )

    @Test
    fun aFailureSaysSoWithNoUndo() =
        runBlocking {
            repository.fails = true
            viewModel.delete(RewardsStates.film)
            val answer = answer()
            assertIs<RewardsNotice.Failed>(answer.notice)
            assertNull(answer.onUndo)
        }
}

/** Records the writes Undo is about; the rest isn't called. */
private class RecordingRewardsRepository : RewardsRepository {
    val calls = Channel<String>(Channel.UNLIMITED)
    var fails = false

    private fun record(call: String) {
        if (fails) throw IllegalStateException("no answer")
        calls.trySend(call)
    }

    override val pointsTotals: Flow<LoadState<List<PointsTotal>>> = emptyFlow()
    override val rewards: Flow<LoadState<List<Reward>>> = emptyFlow()
    override val purchases: Flow<LoadState<List<Purchase>>> = emptyFlow()

    override fun pointsHistory(memberId: String): Flow<LoadState<PointsHistory>> = emptyFlow()

    override suspend fun loadMorePointsHistory(memberId: String) = Unit

    override suspend fun refreshPointsHistory(memberId: String) = Unit

    override suspend fun refreshPointsTotals() = Unit

    override suspend fun refreshRewards() = Unit

    override suspend fun refreshPurchases() = Unit

    override suspend fun adjustPoints(
        memberId: String,
        amount: Int,
        reason: String,
    ): PointsEntry {
        record("points $memberId $amount $reason")
        return RewardsStates.olasHistory.first()
    }

    override suspend fun createReward(reward: NewReward): Reward {
        record("create ${reward.name}")
        return Reward("made", reward.name, reward.description, reward.cost, active = true)
    }

    override suspend fun changeReward(
        rewardId: String,
        changes: RewardChanges,
    ): Reward {
        record("change $rewardId $changes")
        return RewardsStates.film
    }

    override suspend fun deleteReward(rewardId: String) = record("delete $rewardId")

    override suspend fun buyReward(rewardId: String): Purchase = RewardsStates.cinema

    override suspend fun givePurchase(purchaseId: String): Purchase = RewardsStates.cinema

    override suspend fun turnDownPurchase(purchaseId: String): Purchase = RewardsStates.cinema
}
