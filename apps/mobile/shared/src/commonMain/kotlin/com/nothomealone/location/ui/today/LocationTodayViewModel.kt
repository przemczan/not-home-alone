package com.nothomealone.location.ui.today

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.ui.map.mapMembersOf
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.time.nowEachMinute
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Who is where, on Today: the map's own members, from the same cache. It only reads them: it asks no
 * phone for its position, this one or a member's, as the open map does.
 */
class LocationTodayViewModel(
    private val repository: LocationRepository,
    clock: Clock,
) : ViewModel() {
    val uiState: StateFlow<LocationTodayUiState> =
        combine(repository.membersOnMap, nowEachMinute(clock)) { members, now ->
            LocationTodayUiState(members = members.mapContent { todayMembersOf(it, now) }, now = now)
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationTodayUiState(now = clock.now()))

    /** "Try again" on Today. */
    suspend fun refresh() = repository.refreshMembersOnMap()

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** Those Today shows, in the map's order: who shares with the caller, then who paused; never the caller. */
private fun todayMembersOf(
    members: List<MemberOnMap>,
    now: Instant,
): List<MemberOnMap> {
    val onMap = mapMembersOf(members, now)
    return onMap.sharing + onMap.notOnMap.filter { it.sharing == SharingState.Paused }
}

data class LocationTodayUiState(
    val members: LoadState<List<MemberOnMap>> = LoadState.Loading,
    /** Now, by the minute, which the positions' ages are told against. */
    val now: Instant,
) {
    /** Those to show: the ones cached while the last load failed; none until loaded. */
    val shown: List<MemberOnMap>
        get() = (members as? LoadState.Content)?.data.orEmpty()

    val sectionState: TodaySectionState
        get() =
            when (members) {
                LoadState.Loading -> TodaySectionState.Loading
                is LoadState.Error -> TodaySectionState.Failed
                is LoadState.Content -> loadedState(members)
            }

    private fun loadedState(loaded: LoadState.Content<List<MemberOnMap>>): TodaySectionState =
        when {
            loaded.staleError != null -> TodaySectionState.Failed
            loaded.data.isEmpty() -> TodaySectionState.Empty
            else -> TodaySectionState.Shown
        }
}
