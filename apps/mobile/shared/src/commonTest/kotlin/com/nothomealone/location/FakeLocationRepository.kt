package com.nothomealone.location

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.AddressSearchOutcome
import com.nothomealone.location.data.AddressSearchSource
import com.nothomealone.location.data.CheckIn
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.LocationSwitchChange
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.PlaceDraft
import com.nothomealone.location.data.SharingChange
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.location.map.FamilyMapSpec
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * A [LocationRepository] the location tests drive: its members, map, history days, sharing and each day's history
 * are set directly, a day nobody set loads nothing, and each call is recorded as a line in [calls]. A change of the
 * sharing, the places or the alerts is kept as the server would, unless [failure] is set, which every change then
 * throws.
 */
class FakeLocationRepository(
    members: List<MemberOnMap> = LocationStates.sharing,
    map: FamilyMapSpec = LocationStates.readyMap,
    historyDays: Int = 7,
    sharing: SharingSettings = LocationStates.annasSharing,
    places: List<Place> = LocationStates.places,
    alerts: List<PlaceAlert> = LocationStates.annasAlerts,
) : LocationRepository {
    val membersState = MutableStateFlow<LoadState<List<MemberOnMap>>>(LoadState.Content(members, LocationStates.LOADED_AT))
    val mapState = MutableStateFlow<LoadState<FamilyMapSpec>>(LoadState.Content(map, LocationStates.LOADED_AT))
    val historyDaysState = MutableStateFlow<LoadState<Int>>(LoadState.Content(historyDays, LocationStates.LOADED_AT))
    val sharingState = MutableStateFlow<LoadState<SharingSettings>>(LoadState.Content(sharing, LocationStates.LOADED_AT))
    val placesState = MutableStateFlow<LoadState<List<Place>>>(LoadState.Content(places, LocationStates.LOADED_AT))
    val alertsState = MutableStateFlow<LoadState<List<PlaceAlert>>>(LoadState.Content(alerts, LocationStates.LOADED_AT))

    /** While set, saving alerts waits for it before it answers, as a slow server: the change shows meanwhile. */
    var alertsAnswer: CompletableDeferred<Unit>? = null
    private var placesMade = 0

    /** What every change throws while set, as the server refusing it or the phone offline. */
    var failure: Exception? = null
    private var sharesMade = 0

    /** Each day's history by day; a day not here loads none. */
    val histories = mutableMapOf<LocalDate, MutableStateFlow<LoadState<List<PathPoint>>>>()

    val calls = mutableListOf<String>()

    override val membersOnMap: Flow<LoadState<List<MemberOnMap>>> = membersState

    override val historyDays: Flow<LoadState<Int>> = historyDaysState

    override val sharing: Flow<LoadState<SharingSettings>> = sharingState

    override fun mapSpec(look: MapLook): Flow<LoadState<FamilyMapSpec>> = mapState

    override fun history(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ): Flow<LoadState<List<PathPoint>>> {
        calls += "history $memberId $day"
        return historyOf(day)
    }

    /** The state [history] gives for [day], to set. */
    fun historyOf(day: LocalDate): MutableStateFlow<LoadState<List<PathPoint>>> =
        histories.getOrPut(day) { MutableStateFlow(LoadState.Content(emptyList(), LocationStates.LOADED_AT)) }

    override suspend fun refreshMembersOnMap() {
        calls += "refreshMembersOnMap"
    }

    override suspend fun refreshMapSpec(look: MapLook) {
        calls += "refreshMapSpec ${look.flavor} ${look.language}"
    }

    override fun reloadMap() {
        calls += "reloadMap"
    }

    override suspend fun refreshHistory(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ) {
        calls += "refreshHistory $memberId $day"
    }

    override suspend fun refreshSharing() {
        calls += "refreshSharing"
    }

    override suspend fun changeSharing(change: SharingChange): SharingSettings {
        calls += "changeSharing $change"
        failure?.let { throw it }
        val settings = currentSharing().with(change)
        sharingState.value = LoadState.Content(settings, LocationStates.LOADED_AT)
        return settings
    }

    /** What moving the location switch throws while set, apart from [failure]. */
    var switchFailure: Exception? = null

    override suspend fun changeSwitch(change: LocationSwitchChange): SharingSettings {
        calls += "changeSwitch $change"
        (switchFailure ?: failure)?.let { throw it }
        val before = currentSharing()
        val settings =
            when (change) {
                is LocationSwitchChange.On -> {
                    before.copy(
                        location = LocationSwitch.On,
                        stopped = false,
                        pausedUntil = null,
                        shareWith = change.shareWith,
                        temporaryShares = before.temporaryShares.filter { it.id in change.temporaryShareIds },
                    )
                }

                is LocationSwitchChange.Paused -> {
                    before.copy(location = LocationSwitch.Paused, stopped = false, pausedUntil = change.until)
                }

                LocationSwitchChange.Off -> {
                    before.copy(location = LocationSwitch.Off, stopped = true, pausedUntil = null)
                }
            }
        sharingState.value = LoadState.Content(settings, LocationStates.LOADED_AT)
        return settings
    }

    override suspend fun shareForAWhile(
        memberIds: List<String>,
        until: Instant?,
    ): TemporaryShare {
        calls += "shareForAWhile ${memberIds.joinToString(",")} until $until"
        failure?.let { throw it }
        val share = TemporaryShare(id = "s${++sharesMade}", memberIds = memberIds, from = LocationStates.NOW, until = until)
        val current = currentSharing()
        sharingState.value = LoadState.Content(current.copy(temporaryShares = current.temporaryShares + share), LocationStates.LOADED_AT)
        return share
    }

    override suspend fun endTemporaryShare(shareId: String) {
        calls += "endTemporaryShare $shareId"
        failure?.let { throw it }
        val current = currentSharing()
        sharingState.value =
            LoadState.Content(current.copy(temporaryShares = current.temporaryShares.filter { it.id != shareId }), LocationStates.LOADED_AT)
    }

    override suspend fun deleteHistory(memberId: String) {
        calls += "deleteHistory $memberId"
        failure?.let { throw it }
    }

    private fun currentSharing(): SharingSettings = (sharingState.value as LoadState.Content).data

    override suspend fun setWatching(memberIds: List<String>) {
        calls += "setWatching ${memberIds.joinToString(",")}"
    }

    /** What "locate now" throws while set, apart from [failure]. */
    var locateFailure: Exception? = null

    override suspend fun locate(memberId: String) {
        calls += "locate $memberId"
        locateFailure?.let { throw it }
    }

    override val places: Flow<LoadState<List<Place>>> = placesState

    override val placeAlerts: Flow<LoadState<List<PlaceAlert>>> = alertsState

    override suspend fun refreshPlaces() {
        calls += "refreshPlaces"
    }

    /** Adds the place as `p1`, `p2`…, by Anna. */
    override suspend fun addPlace(draft: PlaceDraft): Place {
        calls += "addPlace $draft"
        failure?.let { throw it }
        val place =
            Place(
                id = "p${++placesMade}",
                name = draft.name,
                centre = draft.centre,
                radiusMeters = draft.radiusMeters,
                createdBy = "m1",
                icon = draft.icon,
            )
        placesState.value = LoadState.Content(currentPlaces() + place, LocationStates.LOADED_AT)
        return place
    }

    override suspend fun changePlace(
        placeId: String,
        draft: PlaceDraft,
    ): Place {
        calls += "changePlace $placeId $draft"
        failure?.let { throw it }
        val place =
            currentPlaces()
                .first { it.id == placeId }
                .copy(name = draft.name, centre = draft.centre, radiusMeters = draft.radiusMeters, icon = draft.icon)
        placesState.value = LoadState.Content(currentPlaces().map { if (it.id == placeId) place else it }, LocationStates.LOADED_AT)
        return place
    }

    override suspend fun deletePlace(placeId: String) {
        calls += "deletePlace $placeId"
        failure?.let { throw it }
        placesState.value = LoadState.Content(currentPlaces().filter { it.id != placeId }, LocationStates.LOADED_AT)
    }

    /** What ticking a place for connections throws while set, apart from [failure]. */
    var tickFailure: Exception? = null

    override suspend fun setConnectionsMayKnow(
        placeId: String,
        mayKnow: Boolean,
    ): Place {
        calls += "setConnectionsMayKnow $placeId $mayKnow"
        tickFailure?.let { throw it }
        val places = currentPlaces().map { if (it.id == placeId) it.copy(connectionsMayKnow = mayKnow) else it }
        placesState.value = LoadState.Content(places, LocationStates.LOADED_AT)
        return places.first { it.id == placeId }
    }

    override suspend fun setPlaceAlerts(alerts: List<PlaceAlert>): List<PlaceAlert> {
        calls += "setPlaceAlerts ${alerts.joinToString(",") { "${it.placeId}/${it.memberId}/${it.onArrive}/${it.onLeave}" }}"
        alertsAnswer?.await()
        failure?.let { throw it }
        alertsState.value = LoadState.Content(alerts, LocationStates.LOADED_AT)
        return alerts
    }

    /** What an address search answers for each words; words not here find nothing on the family's map. */
    val searchAnswers = mutableMapOf<String, AddressSearchOutcome>()

    /** While set, a search waits for it before it answers, as a slow server. */
    var searchAnswer: CompletableDeferred<Unit>? = null

    override suspend fun searchAddresses(
        query: String,
        language: String,
    ): AddressSearchOutcome {
        calls += "searchAddresses $query $language"
        searchAnswer?.await()
        return searchAnswers[query] ?: AddressSearchOutcome.Found(AddressSearchSource.MapFile, emptyList())
    }

    /** The check-ins sent, in order. */
    val checkIns = mutableListOf<CheckIn>()

    /** While set, a check-in waits for it before it answers, as a slow server. */
    var checkInAnswer: CompletableDeferred<Unit>? = null

    override suspend fun sendCheckIn(checkIn: CheckIn) {
        calls += "sendCheckIn ${checkIn.text} to ${checkIn.recipientIds.joinToString(",")} chat ${checkIn.postToChat}"
        checkInAnswer?.await()
        failure?.let { throw it }
        checkIns += checkIn
    }

    private fun currentPlaces(): List<Place> = (placesState.value as LoadState.Content).data
}
