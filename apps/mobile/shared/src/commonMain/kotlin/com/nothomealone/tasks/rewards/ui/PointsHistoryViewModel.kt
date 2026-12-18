package com.nothomealone.tasks.rewards.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.rewards.PointsHistoryRoute
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.RewardsRepository
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.ui.LoadMore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone

/**
 * A member's points history: the viewer's own, or for a Parent the member [route] names. It loads
 * [com.nothomealone.tasks.rewards.data.POINTS_HISTORY_PAGE_SIZE] entries at a time as the list nears its end, and a
 * Parent adds or takes away points here, which answers as a [RewardsNotice] for the snackbar.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class PointsHistoryViewModel(
    route: PointsHistoryRoute,
    private val repository: RewardsRepository,
    viewer: Flow<RewardsViewer>,
    switchedOff: Flow<Boolean>,
    familyZone: Flow<TimeZone>,
) : ViewModel() {
    private val noticeChannel = Channel<RewardsNotice>(Channel.BUFFERED)
    private val loadingMore = MutableStateFlow(LoadMore.Idle)

    /** What adding or taking away points answered, for the snackbar. */
    val notices: Flow<RewardsNotice> = noticeChannel.receiveAsFlow()

    /** Whose history shows: the route's member, or the viewer's own; null until the viewer is known. */
    private val memberId: StateFlow<String?> =
        viewer
            .map { route.memberId ?: it.memberId }
            .distinctUntilChanged()
            .stateIn(viewModelScope, SharingStarted.Eagerly, route.memberId)

    private val history: Flow<LoadState<PointsHistory>> =
        combine(memberId, viewer) { member, current -> member?.takeIf { current.maySeeHistoryOf(it) } }
            .distinctUntilChanged()
            .flatMapLatest { member -> if (member == null) flowOf(LoadState.Loading) else repository.pointsHistory(member) }

    val uiState: StateFlow<PointsHistoryUiState> =
        combine(
            combine(viewer, switchedOff, familyZone, ::Triple),
            memberId,
            history,
            repository.pointsTotals,
            loadingMore,
        ) { (current, off, zone), member, entries, totals, more ->
            PointsHistoryUiState(
                viewer = current,
                switchedOff = off,
                zone = zone,
                memberId = member,
                history = entries,
                totals = (totals as? LoadState.Content)?.data.orEmpty(),
                loadMore = more,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PointsHistoryUiState(memberId = route.memberId))

    /** Pull to refresh and "Try again". */
    suspend fun refresh() {
        memberId.value?.let { repository.refreshPointsHistory(it) }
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

    /** A Parent adds [amount] points to the member, or takes them away below 0, with [reason]. */
    fun adjust(
        amount: Int,
        reason: String,
    ) {
        val member = memberId.value ?: return
        val name = uiState.value.memberName
        viewModelScope.launch {
            val notice =
                try {
                    repository.adjustPoints(member, amount, reason)
                    RewardsNotice.Adjusted(amount, name.orEmpty())
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (error: Exception) {
                    RewardsNotice.Failed(error)
                }
            noticeChannel.send(notice)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class PointsHistoryUiState(
    val viewer: RewardsViewer = RewardsViewer.None,
    /** Whether Rewards is off for the member, as the modules say once loaded: design 11.13. */
    val switchedOff: Boolean = false,
    val zone: TimeZone = TimeZone.UTC,
    /** Whose history it is; null until the viewer is known. */
    val memberId: String? = null,
    val history: LoadState<PointsHistory> = LoadState.Loading,
    /** The totals the viewer sees, which name the members: every member's for a Parent. */
    val totals: List<PointsTotal> = emptyList(),
    val loadMore: LoadMore = LoadMore.Idle,
) {
    /** Design 11.14: a Child opened another member's history, which is a Parent's alone to see. */
    val notAvailable: Boolean
        get() = viewer.memberId != null && memberId != null && !viewer.maySeeHistoryOf(memberId)

    /** Whose history it is, by name, once the totals name them. */
    val memberName: String? get() = totals.firstOrNull { it.memberId == memberId }?.displayName

    /** A member's name by id, for who made a change: null for one the totals don't list. */
    fun nameOf(memberId: String): String? = totals.firstOrNull { it.memberId == memberId }?.displayName

    /** A Parent adds or takes away points from anyone, themselves too. */
    val mayAdjust: Boolean get() = viewer.mayManagePoints && memberId != null
}
