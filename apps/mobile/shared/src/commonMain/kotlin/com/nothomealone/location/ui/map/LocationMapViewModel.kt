package com.nothomealone.location.ui.map

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.MapWatching
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.map.FamilyMapSpec
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.minutes

/**
 * The Map tab (design 1.1, 1.2 and 2): who shares with the member, newest first, the member whose card is open,
 * and how many days of history the family keeps. While the tab is in view ([mapShown]) it tells the server which
 * members it draws, again every minute, so their phones stay live; [mapHidden] says the map closed.
 */
class LocationMapViewModel(
    private val repository: LocationRepository,
    private val watching: MapWatching,
) : ViewModel() {
    private val selectedId = MutableStateFlow<String?>(null)
    private var renewing: Job? = null

    val uiState: StateFlow<LocationMapUiState> =
        combine(repository.membersOnMap, repository.historyDays, selectedId) { members, historyDays, selected ->
            LocationMapUiState(
                members = members.mapContent(::mapMembersOf),
                historyDays = (historyDays as? LoadState.Content)?.data,
                selectedMemberId = selected,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationMapUiState())

    /** The family's map in [look], the app's colours and language. */
    fun map(look: MapLook): Flow<LoadState<FamilyMapSpec>> = repository.mapSpec(look)

    /** Opens [memberId]'s card, from the list or their marker; null closes it, back to the list. */
    fun select(memberId: String?) {
        selectedId.value = memberId
    }

    /** Pull to refresh and "Try again" on the list. */
    suspend fun refresh() = repository.refreshMembersOnMap()

    /** "Try again" on the map. */
    suspend fun refreshMap(look: MapLook) = repository.refreshMapSpec(look)

    /**
     * The map came into view: the members it draws are watched once they are known, again whenever they change,
     * and every minute, as the server forgets a map that stops renewing (docs/location/api.md#watching).
     */
    fun mapShown() {
        renewing?.cancel()
        renewing =
            viewModelScope.launch {
                uiState
                    .mapNotNull { (it.members as? LoadState.Content)?.data?.watchedIds?.sorted() }
                    .distinctUntilChanged()
                    .collectLatest { memberIds ->
                        while (true) {
                            watching.send(memberIds)
                            delay(WATCH_RENEW_EVERY)
                        }
                    }
            }
    }

    /** The map left the screen, or the app the foreground: no phone stays live for a map nobody looks at. */
    fun mapHidden() {
        renewing?.cancel()
        renewing = null
        watching.send(emptyList())
    }

    override fun onCleared() {
        if (renewing != null) mapHidden()
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        val WATCH_RENEW_EVERY = 1.minutes
    }
}

data class LocationMapUiState(
    val members: LoadState<MapMembers> = LoadState.Loading,
    /** Null until the family's setting loads, or when it couldn't. */
    val historyDays: Int? = null,
    val selectedMemberId: String? = null,
) {
    /** The member whose card is open, once the list loaded with them in it; their card closes when they leave it. */
    val selected: MemberOnMap?
        get() = selectedMemberId?.let { id -> (members as? LoadState.Content)?.data?.find(id) }
}
