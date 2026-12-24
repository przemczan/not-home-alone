package com.nothomealone.tasks.rewards.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.data.TasksRepository
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.ui.components.LoadMore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * A member's points history: the viewer's own, or for a Parent the member [route] names. It loads
 * [com.nothomealone.tasks.rewards.data.POINTS_HISTORY_PAGE_SIZE] entries at a time as the list nears its end, and a
 * Parent adds or takes away points here.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PointsHistoryViewModel(
    route: PointsHistoryRoute,
    private val repository: RewardsRepository,
    tasksRepository: TasksRepository,
    membersRepository: MembersRepository,
    around: Flow<RewardsAround>,
) : ViewModel() {
    private val acts = RewardsActs(repository, viewModelScope)
    private val loadingMore = MutableStateFlow(LoadMore.Idle)

    val answers: Flow<RewardsAnswer> = acts.answers

    /** Whose history shows: the route's member, or the viewer's own; null until the viewer is known. */
    private val memberId: StateFlow<String?> =
        around
            .map { route.memberId ?: it.viewer.memberId }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.Eagerly, route.memberId)

    private val history: Flow<LoadState<PointsHistory>> =
        combine(memberId, around) { member, current -> member?.takeIf { current.viewer.maySeeHistoryOf(it) } }
            .distinctUntilChanged()
            .flatMapLatest { member -> if (member == null) flowOf(LoadState.Loading) else repository.pointsHistory(member) }

    val uiState: StateFlow<PointsHistoryUiState> =
        combine(
            combine(around, memberId, ::Pair),
            rewardsPeopleOf(membersRepository, tasksRepository),
            history,
            repository.pointsTotals,
            combine(loadingMore, acts.busy, ::Pair),
        ) { (current, member), people, entries, totals, (more, busy) ->
            PointsHistoryUiState(
                around = current,
                memberId = member,
                people = people,
                history = entries,
                totals = childrenFirst((totals as? LoadState.Content)?.data.orEmpty(), people),
                loadMore = more,
                saving = POINTS_BY_HAND in busy,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PointsHistoryUiState(memberId = route.memberId))

    /** Pull to refresh and "Try again". */
    suspend fun refresh() =
        coroutineScope {
            launch { repository.refreshPointsTotals() }
            memberId.value?.let { launch { repository.refreshPointsHistory(it) } }
        }

    /** The next page, once at a time; a failure says so at the list's end, where it is tried again. */
    fun loadMore() {
        val member = memberId.value ?: return
        if (loadingMore.value == LoadMore.Loading) return
        loadingMore.value = LoadMore.Loading
        viewModelScope.launch {
            loadingMore.value =
                try {
                    repository.loadMorePointsHistory(member)
                    LoadMore.Idle
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    LoadMore.Failed
                }
        }
    }

    /** A Parent adds [amount] points to [member], or takes them away below 0, with [reason]. */
    fun changePoints(
        member: PointsTotal,
        amount: Int,
        reason: String,
    ) = acts.changePoints(member, amount, reason)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class PointsHistoryUiState(
    val around: RewardsAround = RewardsAround(),
    /** Whose history it is; null until the viewer is known. */
    val memberId: String? = null,
    val people: RewardsPeople = RewardsPeople(),
    val history: LoadState<PointsHistory> = LoadState.Loading,
    /** The totals the viewer sees: every member's for a Parent, the Children's first. */
    val totals: List<PointsTotal> = emptyList(),
    val loadMore: LoadMore = LoadMore.Idle,
    /** Points are being added or taken away. */
    val saving: Boolean = false,
) {
    /** A Child opened another member's history, which is a Parent's alone to see. */
    val notAvailable: Boolean
        get() = around.viewer.memberId != null && memberId != null && !around.viewer.maySeeHistoryOf(memberId)

    val own: Boolean get() = memberId == null || memberId == around.viewer.memberId

    /** Whose history it is, with their points, once the totals load. */
    val member: PointsTotal? get() = totals.firstOrNull { it.memberId == memberId }

    /** A Parent changes anyone's points, their own too. */
    val mayChange: Boolean get() = around.viewer.mayManagePoints
}
