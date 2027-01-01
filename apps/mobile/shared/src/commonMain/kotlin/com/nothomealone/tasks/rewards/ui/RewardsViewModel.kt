package com.nothomealone.tasks.rewards.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.data.purchasesToAnswer
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * Rewards: the totals, the rewards and the purchases, with the points each member still has to be approved, and what
 * buying, handing over and managing the rewards answer.
 */
class RewardsViewModel(
    private val repository: RewardsRepository,
    private val tasksRepository: TasksRepository,
    membersRepository: MembersRepository,
    around: Flow<RewardsAround>,
) : ViewModel() {
    private val acts = RewardsActs(repository, viewModelScope)

    val answers: Flow<RewardsAnswer> = acts.answers

    val uiState: StateFlow<RewardsUiState> =
        combine(
            around,
            rewardsPeopleOf(membersRepository, tasksRepository),
            combine(repository.pointsTotals, repository.rewards, repository.purchases, ::loadedRewards),
            acts.busy,
            ::RewardsUiState,
        ).stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), RewardsUiState())

    /** Pull to refresh and "Try again": everything the screen shows. */
    suspend fun refresh() =
        coroutineScope {
            launch { repository.refreshPointsTotals() }
            launch { repository.refreshRewards() }
            launch { repository.refreshPurchases() }
            launch { tasksRepository.refreshTasks(TaskView.All) }
        }

    /** A Child's purchase waits for a Parent; a Parent's is given at once. */
    fun buy(reward: Reward) =
        acts.act(reward.id) {
            val purchase = repository.buyReward(reward.id)
            RewardsAnswer(reward.id, RewardsNotice.Bought(reward.name, waiting = purchase.status == PurchaseStatus.Waiting))
        }

    fun give(
        purchase: Purchase,
        buyer: String,
    ) = acts.act(purchase.id) {
        repository.givePurchase(purchase.id)
        RewardsAnswer(purchase.id, RewardsNotice.Given(purchase.rewardName, buyer))
    }

    /** Turns [purchase] down, giving [buyer] their points back. */
    fun turnDown(
        purchase: Purchase,
        buyer: String,
    ) = acts.act(purchase.id) {
        repository.turnDownPurchase(purchase.id)
        RewardsAnswer(purchase.id, RewardsNotice.TurnedDown(purchase.points, buyer))
    }

    fun create(reward: NewReward) =
        acts.act(NEW_REWARD) {
            val created = repository.createReward(reward)
            RewardsAnswer(NEW_REWARD, RewardsNotice.Added(created.name)) { acts.undo { repository.deleteReward(created.id) } }
        }

    fun change(
        reward: Reward,
        changes: RewardChanges,
    ) = acts.act(reward.id) {
        val changed = repository.changeReward(reward.id, changes)
        RewardsAnswer(reward.id, RewardsNotice.Saved(changed.name)) {
            acts.undo { repository.changeReward(reward.id, changes.backTo(reward)) }
        }
    }

    fun delete(reward: Reward) =
        acts.act(reward.id) {
            repository.deleteReward(reward.id)
            RewardsAnswer(reward.id, RewardsNotice.Deleted(reward.name))
        }

    /** Adds [amount] points to [member], or takes them away below 0. */
    fun changePoints(
        member: PointsTotal,
        amount: Int,
        reason: String,
    ) = acts.changePoints(member, amount, reason)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** What puts [reward] back as it was before these changes. */
private fun RewardChanges.backTo(reward: Reward): RewardChanges =
    RewardChanges(
        name = name?.let { reward.name },
        description = description?.let { reward.description },
        cost = cost?.let { reward.cost },
        active = active?.let { reward.active },
        emoji = emoji?.let { reward.emoji },
    )

/** What the server knows of the points and rewards, as the viewer may see it. */
data class LoadedRewards(
    val totals: List<PointsTotal>,
    val rewards: List<Reward>,
    val purchases: List<Purchase>,
)

/** The three as one state: their content together once all loaded, else the first error, else loading. */
internal fun loadedRewards(
    totals: LoadState<List<PointsTotal>>,
    rewards: LoadState<List<Reward>>,
    purchases: LoadState<List<Purchase>>,
): LoadState<LoadedRewards> {
    val all = listOf(totals, rewards, purchases)
    all.firstNotNullOfOrNull { it as? LoadState.Error }?.let { return it }
    if (totals !is LoadState.Content || rewards !is LoadState.Content || purchases !is LoadState.Content) return LoadState.Loading
    return LoadState.Content(
        data = LoadedRewards(totals.data, rewards.data, purchases.data),
        loadedAt = minOf(totals.loadedAt, rewards.loadedAt, purchases.loadedAt),
        staleError = totals.staleError ?: rewards.staleError ?: purchases.staleError,
    )
}

data class RewardsUiState(
    val around: RewardsAround = RewardsAround(),
    val people: RewardsPeople = RewardsPeople(),
    val loaded: LoadState<LoadedRewards> = LoadState.Loading,
    /** What is being acted on, whose buttons wait: rewards' and purchases' ids, [NEW_REWARD] and [POINTS_BY_HAND]. */
    val busy: Set<String> = emptySet(),
) {
    private val data: LoadedRewards? get() = (loaded as? LoadState.Content)?.data

    /** A Parent sees everyone's points and manages the rewards; a Child what their own points can buy. */
    val managing: Boolean get() = around.viewer.mayManageRewards

    /** The viewer's own total; 0 for a member with no entries. */
    val ownTotal: Int
        get() =
            data
                ?.totals
                ?.firstOrNull { it.memberId == around.viewer.memberId }
                ?.points ?: 0

    /** The members a Parent sees the points of, the Children first, as the points are mostly theirs. */
    val totals: List<PointsTotal> get() = childrenFirst(data?.totals.orEmpty(), people)

    /** The rewards by name as listed, a Parent's switched-off ones last. */
    val rewards: List<Reward> get() = data?.rewards.orEmpty().sortedBy { !it.active }

    /** What a Parent hands over or turns down, bought last first. */
    val toHandOver: List<Purchase>
        get() = if (managing) purchasesToAnswer(around.viewer.memberId, data?.purchases.orEmpty()) else emptyList()

    val ownPurchases: List<Purchase> get() = data?.purchases.orEmpty().filter { it.memberId == around.viewer.memberId }

    /** The points of the viewer's own tasks that wait for a Parent. */
    val ownToApprove: Int get() = people.toApprove[around.viewer.memberId] ?: 0
}

internal fun childrenFirst(
    totals: List<PointsTotal>,
    people: RewardsPeople,
): List<PointsTotal> = totals.sortedBy { people.members[it.memberId]?.role != MemberRole.Child }
