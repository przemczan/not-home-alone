package com.nothomealone.location.ui.map

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.MapWatching
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.isNoPhoneToReach
import com.nothomealone.location.data.isRateLimited
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.minutes

/**
 * Location's map (docs/location/design/redesign.html B.1, B.2 and B.4): who shares with the member, newest first, the
 * family's places and the member's alerts for them, and the person's or the place's card open in the sheet, one at a
 * time. Long-pressing the map to add a place needs edit on Location ([permission]). While the map is in view
 * ([mapShown]) it tells the server which members it draws, again every minute, so their phones stay live;
 * [mapHidden] says the map closed.
 *
 * The member's own dot (design 1.5) follows [phonePosition], the phone's own fixes, only while the tab is in view,
 * and their last shared position otherwise ([yourDotOf]). Each time the tab comes into view the map's description
 * loads again, as an admin may have changed its source while no live event could reach the phone (design 3).
 *
 * "Locate now" ([locate], design 1.3) asks a member's phone for a fresh position: "Locating…" until the map has
 * a position newer than the one shown when asked, "No answer yet" after [LOCATE_ANSWER_WAIT] without one, or
 * why the server refused. A newer position ends any of them.
 */
class LocationMapViewModel(
    private val repository: LocationRepository,
    private val watching: MapWatching,
    /** The phone's own position while collected, null while the app may not read it ([com.nothomealone.location.phone.ownPosition]). */
    phonePosition: Flow<LocationFix?>,
    /** The member's permission on Location; null until known. */
    permission: Flow<ModulePermission?>,
) : ViewModel() {
    private val open = MutableStateFlow(OpenCard())
    private var renewing: Job? = null
    private val locates = MutableStateFlow<Map<String, MemberLocate>>(emptyMap())
    private val locating = mutableMapOf<String, Job>()
    private val inView = MutableStateFlow(false)

    // The phone is asked for its position only while the map is in view.
    @OptIn(ExperimentalCoroutinesApi::class)
    private val phoneFix: Flow<LocationFix?> = inView.flatMapLatest { shown -> if (shown) phonePosition else flowOf(null) }

    private val placesAndAlerts: Flow<PlacesAndAlerts> =
        combine(repository.places, repository.placeAlerts, permission) { places, alerts, modulePermission ->
            PlacesAndAlerts(
                places = (places as? LoadState.Content)?.data.orEmpty(),
                alerts = (alerts as? LoadState.Content)?.data.orEmpty(),
                canEdit = modulePermission == ModulePermission.Edit,
            )
        }

    val uiState: StateFlow<LocationMapUiState> =
        combine(
            repository.membersOnMap,
            open,
            locates,
            phoneFix,
            placesAndAlerts,
        ) { members, card, asked, fix, placed ->
            val mapMembers = members.mapContent(::mapMembersOf)
            val loaded = (mapMembers as? LoadState.Content)?.data
            LocationMapUiState(
                members = mapMembers,
                selectedMemberId = card.memberId,
                openPlaceId = card.placeId,
                locates = asked.filterNot { (memberId, locate) -> locate.answeredBy(loaded?.find(memberId)) },
                yourDot = yourDotOf(loaded?.you, fix),
                places = placed.places,
                alerts = placed.alerts,
                canEdit = placed.canEdit,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LocationMapUiState())

    /** The family's map in [look], the app's colours and language. */
    fun map(look: MapLook): Flow<LoadState<FamilyMapSpec>> = repository.mapSpec(look)

    /** Opens [memberId]'s card, from the list or their marker, in place of any card open; null closes it, back to the list. */
    fun select(memberId: String?) {
        open.value = OpenCard(memberId = memberId)
    }

    /** Opens [placeId]'s card, from the Places list or a link, in place of any card open; null closes it, back to the list. */
    fun openPlace(placeId: String?) {
        open.value = OpenCard(placeId = placeId)
    }

    /**
     * "Locate now" or "Locate again" on [memberId]'s card: asks the server to push to their phone, then waits
     * [LOCATE_ANSWER_WAIT] for a newer position, which the map's live event brings. Asking again starts over.
     */
    fun locate(memberId: String) {
        val shownAt =
            (uiState.value.members as? LoadState.Content)
                ?.data
                ?.find(memberId)
                ?.latest
                ?.recordedAt
        locating.remove(memberId)?.cancel()
        setLocate(memberId, MemberLocate(LocateStep.Locating, shownAt))
        locating[memberId] =
            viewModelScope.launch {
                val refused =
                    try {
                        repository.locate(memberId)
                        null
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (failed: Exception) {
                        when {
                            isNoPhoneToReach(failed) -> LocateStep.NoPhone
                            isRateLimited(failed) -> LocateStep.TooSoon
                            else -> LocateStep.Failed
                        }
                    }
                if (refused != null) {
                    setLocate(memberId, MemberLocate(refused, shownAt))
                } else {
                    delay(LOCATE_ANSWER_WAIT)
                    // A newer position meanwhile hides it whatever the step, so this only shows when none came.
                    setLocate(memberId, MemberLocate(LocateStep.NoAnswer, shownAt))
                }
            }
    }

    private fun setLocate(
        memberId: String,
        locate: MemberLocate,
    ) {
        locates.update { it + (memberId to locate) }
    }

    /** Pull to refresh and "Try again" on the list: the map's description loads again with the members (design 3). */
    suspend fun refresh() {
        repository.reloadMap()
        repository.refreshMembersOnMap()
    }

    /** "Try again" on the map. */
    suspend fun refreshMap(look: MapLook) = repository.refreshMapSpec(look)

    /**
     * The map came into view, as the tab opens or the app comes back: its description loads again, the phone's own
     * position is followed, and the members it draws are watched once they are known, again whenever they change,
     * and every minute, as the server forgets a map that stops renewing (docs/location/api.md#watching).
     */
    fun mapShown() {
        repository.reloadMap()
        inView.value = true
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
        inView.value = false
        renewing?.cancel()
        renewing = null
        watching.send(emptyList())
    }

    override fun onCleared() {
        if (renewing != null) mapHidden()
    }

    /** The card open in the sheet: a person's or a place's, never both; neither shows the lists. */
    private data class OpenCard(
        val memberId: String? = null,
        val placeId: String? = null,
    )

    private data class PlacesAndAlerts(
        val places: List<Place>,
        val alerts: List<PlaceAlert>,
        val canEdit: Boolean,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        val WATCH_RENEW_EVERY = 1.minutes
    }
}

data class LocationMapUiState(
    val members: LoadState<MapMembers> = LoadState.Loading,
    val selectedMemberId: String? = null,
    /** The place whose card is open (B.4). */
    val openPlaceId: String? = null,
    /** "Locate now" by member, those a newer position answered left out. */
    val locates: Map<String, MemberLocate> = emptyMap(),
    /** Where the member's own dot is drawn (design 1.5); null with no position to draw. */
    val yourDot: YourDot? = null,
    /** The family's places, drawn on the map; none until they load. */
    val places: List<Place> = emptyList(),
    /** The member's own arrive and leave alerts, which a person's card names for the place they are at. */
    val alerts: List<PlaceAlert> = emptyList(),
    /** Edit on Location: a long-press on the map adds a place there. */
    val canEdit: Boolean = false,
) {
    /** The member themselves, with their own state and newest position, once the list loaded: their chip and card. */
    val you: MemberOnMap?
        get() = (members as? LoadState.Content)?.data?.you

    /** The members whose phones are being asked now, whose markers pulse. */
    val locatingIds: Set<String>
        get() = locates.filterValues { it.step == LocateStep.Locating }.keys

    /** The member whose card is open, once the list loaded with them in it; their card closes when they leave it. */
    val selected: MemberOnMap?
        get() = selectedMemberId?.let { id -> (members as? LoadState.Content)?.data?.find(id) }

    /** The place whose card is open, once the places loaded with it. */
    val openPlace: Place?
        get() = openPlaceId?.let { id -> places.find { it.id == id } }

    /** [placeId]'s place, such as the one a member is at, once the places loaded with it. */
    fun place(placeId: String): Place? = places.find { it.id == placeId }
}
