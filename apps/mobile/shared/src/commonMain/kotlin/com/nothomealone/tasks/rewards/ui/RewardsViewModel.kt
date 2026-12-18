package com.nothomealone.tasks.rewards.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.data.TaskView
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.rewards.data.NewReward
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardChanges
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.rewards.data.pointsWaitingFor
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone

/**
 * Rewards (design 9.5) and a Parent's Manage rewards: the totals, the rewards, the purchases, the points still
 * waiting for approval, and what buying, handing over and managing the rewards answer, as [RewardsNotice]s for the
 * screen's snackbar. A reward or purchase being acted on is in [RewardsUiState.busy] until the server answers.
 */
class RewardsViewModel(
    private val repository: RewardsRepository,
    tasksRepository: TasksRepository,
    viewer: Flow<RewardsViewer>,
    switchedOff: Flow<Boolean>,
    familyZone: Flow<TimeZone>,
) : ViewModel() {
    private val noticeChannel = Channel<RewardsNotice>(Channel.BUFFERED)
    private val busy = MutableStateFlow<Set<String>>(emptySet())

    /** What the actions answer, one at a time, for the snackbar. */
    val notices: Flow<RewardsNotice> = noticeChannel.receiveAsFlow()

    private val waitingTasks =
        tasksRepository.tasks(TaskView.All).map { (it as? LoadState.Content)?.data?.tasks.orEmpty() }.onStart { emit(emptyList()) }

    val uiState: StateFlow<RewardsUiState> =
        combine(
            combine(viewer, switchedOff, familyZone, ::Triple),
            repository.pointsTotals,
            repository.rewards,
            repository.purchases,
            combine(waitingTasks, busy, ::Pair),
        ) { (current, off, zone), totals, rewards, purchases, (tasks, acting) ->
            RewardsUiState(
                viewer = current,
                switchedOff = off,
                zone = zone,
                totals = totals,
                rewards = rewards,
                purchases = purchases,
                waitingPoints = pointsWaitingFor(current.memberId, tasks),
                busy = acting,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), RewardsUiState())

    /** Pull to refresh and "Try again": everything the screen shows. */
    suspend fun refresh() =
        coroutineScope {
            launch { repository.refreshPointsTotals() }
            launch { repository.refreshRewards() }
            launch { repository.refreshPurchases() }
        }

    /** Buys [reward], once asked in its dialog: a Child's waits for a Parent, a Parent's is given at once. */
    fun buy(reward: Reward) =
        act(reward.id) {
            val purchase = repository.buyReward(reward.id)
            RewardsNotice.Bought(reward.name, waiting = purchase.status == PurchaseStatus.Waiting)
        }

    fun give(purchase: Purchase) =
        act(purchase.id) {
            repository.givePurchase(purchase.id)
            RewardsNotice.Given(purchase.rewardName)
        }

    /** Turns [purchase] down, giving [buyer] their points back. */
    fun turnDown(
        purchase: Purchase,
        buyer: String,
    ) = act(purchase.id) {
        repository.turnDownPurchase(purchase.id)
        RewardsNotice.TurnedDown(purchase.rewardName, purchase.points, buyer)
    }

    fun create(reward: NewReward) =
        act(NEW_REWARD) {
            repository.createReward(reward)
            RewardsNotice.Added(reward.name)
        }

    fun change(
        reward: Reward,
        changes: RewardChanges,
    ) = act(reward.id) {
        if (changes != RewardChanges()) repository.changeReward(reward.id, changes)
        RewardsNotice.Saved
    }

    /** Switches [reward] off, so nobody can buy it, or on again. */
    fun switch(
        reward: Reward,
        active: Boolean,
    ) = act(reward.id) {
        repository.changeReward(reward.id, RewardChanges(active = active))
        RewardsNotice.Switched(reward.name, active)
    }

    fun delete(reward: Reward) =
        act(reward.id) {
            repository.deleteReward(reward.id)
            RewardsNotice.Deleted(reward.name)
        }

    /** Runs [action] for [id], unless it already runs, and says how it went. */
    private fun act(
        id: String,
        action: suspend () -> RewardsNotice,
    ) {
        if (id in busy.value) return
        busy.update { it + id }
        viewModelScope.launch {
            val notice =
                try {
                    action()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    RewardsNotice.Failed(error)
                } finally {
                    busy.update { it - id }
                }
            noticeChannel.send(notice)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L

        /** What [busy] holds while a new reward is made. */
        const val NEW_REWARD = "new"
    }
}

/** What an action on the rewards answered, for the snackbar. */
sealed interface RewardsNotice {
    /** [reward] bought: [waiting] for a Parent to hand it over, as a Child's purchase is, or given at once. */
    data class Bought(
        val reward: String,
        val waiting: Boolean,
    ) : RewardsNotice

    data class Given(
        val reward: String,
    ) : RewardsNotice

    /** [reward] turned down, its [points] given back to [buyer]. */
    data class TurnedDown(
        val reward: String,
        val points: Int,
        val buyer: String,
    ) : RewardsNotice

    data class Added(
        val reward: String,
    ) : RewardsNotice

    data object Saved : RewardsNotice

    data class Switched(
        val reward: String,
        val active: Boolean,
    ) : RewardsNotice

    data class Deleted(
        val reward: String,
    ) : RewardsNotice

    /** Points added to, or taken from, [member] by hand. */
    data class Adjusted(
        val amount: Int,
        val member: String,
    ) : RewardsNotice

    /** The server refused it or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : RewardsNotice
}

data class RewardsUiState(
    val viewer: RewardsViewer = RewardsViewer.None,
    /** Whether Rewards is off for the member, as the modules say once loaded: design 11.13. */
    val switchedOff: Boolean = false,
    /** The family's time zone, which dates the purchases. */
    val zone: TimeZone = TimeZone.UTC,
    val totals: LoadState<List<PointsTotal>> = LoadState.Loading,
    val rewards: LoadState<List<Reward>> = LoadState.Loading,
    val purchases: LoadState<List<Purchase>> = LoadState.Loading,
    /** The points of the viewer's tasks waiting for a Parent's approval. */
    val waitingPoints: Int = 0,
    /** The ids of the rewards and purchases being acted on, whose buttons wait. */
    val busy: Set<String> = emptySet(),
) {
    /** The viewer's own total, once the totals load; 0 for a member with no entries. */
    val ownTotal: Int?
        get() = (totals as? LoadState.Content)?.data?.let { list -> list.firstOrNull { it.memberId == viewer.memberId }?.points ?: 0 }

    /** Each member's display name, by id, as the totals list them: a Parent's has every member. */
    val names: Map<String, String>
        get() = (totals as? LoadState.Content)?.data.orEmpty().associate { it.memberId to it.displayName }

    /** The rewards and the totals both, as the screen's top half needs them, the first error or loading otherwise. */
    val loaded: LoadState<Pair<List<Reward>, List<PointsTotal>>>
        get() = bothOf(rewards, totals)
}

/** [first] and [second] as one state: their content together once both loaded, else the first error, else loading. */
internal fun <A, B> bothOf(
    first: LoadState<A>,
    second: LoadState<B>,
): LoadState<Pair<A, B>> =
    when {
        first is LoadState.Error -> {
            first
        }

        second is LoadState.Error -> {
            second
        }

        first is LoadState.Content && second is LoadState.Content -> {
            LoadState.Content(
                data = first.data to second.data,
                loadedAt = minOf(first.loadedAt, second.loadedAt),
                staleError = first.staleError ?: second.staleError,
            )
        }

        else -> {
            LoadState.Loading
        }
    }
