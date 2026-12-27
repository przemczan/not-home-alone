package com.nothomealone.location.data

import com.nothomealone.api.models.CreateTemporaryShareRequest
import com.nothomealone.api.models.SetLocationWatchingRequest
import com.nothomealone.api.models.SetOwnHomeOrAwayRequest
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.NotSignedInException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.isNotFound
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.members.MembersQueries
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModuleKeys
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.plus
import kotlin.time.Instant

/**
 * The family map (docs/location/spec.md, api.md) through the QueryCache, in memory only
 * (docs/mobile-app/decisions/0006): who shares with the member, the family's map, a member's history by day,
 * and the member's own sharing settings with what changes them. A live event invalidates what it makes out of
 * date ([com.nothomealone.location.LocationModuleEntry]); each change here keeps what it changed up to date.
 *
 * Each change fails as the generated API does: an [ApiProblemException] for an answer outside 2xx, such as
 * `/problems/shared-device`, [NotSignedInException] while signed out, and a network error offline.
 */
interface LocationRepository {
    /**
     * Every member the caller may see on the map, the caller too ([MemberOnMap.isYou]), named and coloured as the
     * family list has them, in the server's order; loading until both lists are in.
     */
    val membersOnMap: Flow<LoadState<List<MemberOnMap>>>

    /** How many days of positions the family keeps, as an admin set it; 0 keeps the newest only. */
    val historyDays: Flow<LoadState<Int>>

    /** The member's own sharing settings, which carry the days of history kept too. */
    val sharing: Flow<LoadState<SharingSettings>>

    /** The family's map in [look], with what the renderer needs to load it from the signed-in server. */
    fun mapSpec(look: MapLook): Flow<LoadState<FamilyMapSpec>>

    /**
     * [memberId]'s positions on [day] in [timeZone], from its midnight to the next, oldest first: only times
     * they shared with the caller. A member who doesn't share with the caller now fails as [isNotSharedWithYou].
     */
    fun history(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ): Flow<LoadState<List<PathPoint>>>

    /** Pull to refresh and "Try again" on the list: the map's members and the family list that names them. */
    suspend fun refreshMembersOnMap()

    suspend fun refreshMapSpec(look: MapLook)

    /**
     * Loads the family's map in every look again, as an admin may have changed its source since (design 3): the map
     * shown stays until the new one is in. It doesn't wait for the load.
     */
    fun reloadMap()

    suspend fun refreshHistory(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    )

    /** "Try again" on Your location and coming back to it: the member's settings and the family list that names them. */
    suspend fun refreshSharing()

    /** Replaces the member's sharing settings with [change]; answers them as the server keeps them now. */
    suspend fun changeSharing(change: SharingChange): SharingSettings

    /** Lets [memberIds] see the member until [until], or until it is ended when null; [sharing] loads it in. */
    suspend fun shareForAWhile(
        memberIds: List<String>,
        until: Instant?,
    ): TemporaryShare

    /** Ends one of the member's "Share my location for a while" now. */
    suspend fun endTemporaryShare(shareId: String)

    /** Deletes every position kept for [memberId], their newest too: the member's own, or a Child's by a Parent. */
    suspend fun deleteHistory(memberId: String)

    /**
     * Tells the server which members the open map shows, so their phones send more often while it's open; an
     * empty list says the map closed (docs/location/api.md#watching).
     */
    suspend fun setWatching(memberIds: List<String>)

    /**
     * "Locate now": asks [memberId]'s phone for a fresh position, which comes as a newer position on the map
     * (docs/location/decisions/0007-live-position-and-locate-now.md). Fails as [isNoPhoneToReach] without a
     * phone to ask, [isRateLimited] when asked again within a minute.
     */
    suspend fun locate(memberId: String)

    /** The family's places, in the server's order (docs/location/places.md). */
    val places: Flow<LoadState<List<Place>>>

    /** The caller's own arrive and leave alerts, every place's. */
    val placeAlerts: Flow<LoadState<List<PlaceAlert>>>

    /** Pull to refresh and "Try again" on the places: the places, the caller's alerts and who is where. */
    suspend fun refreshPlaces()

    /** Adds a place for the whole family; answers it as the server keeps it. */
    suspend fun addPlace(draft: PlaceDraft): Place

    /** Moves, renames or resizes [placeId]; answers it as the server keeps it now. */
    suspend fun changePlace(
        placeId: String,
        draft: PlaceDraft,
    ): Place

    /**
     * Deletes [placeId] with everyone's alerts for it: only its creator, a Parent or an admin, others failing as
     * [isForbidden].
     */
    suspend fun deletePlace(placeId: String)

    /**
     * Marks [placeId] as the family's Home, in place of any other, or takes the mark off when not [isHome]; Parents
     * only, others failing as [isForbidden]. Answers the place as the server keeps it now.
     */
    suspend fun setHome(
        placeId: String,
        isHome: Boolean,
    ): Place

    /**
     * Whether connections may know when the caller is home, or, for a Parent, when [childId] is, a Child without
     * control. Content of null where there is no such choice to show: the server is older than it, or the Child decides
     * about their own location.
     */
    fun homeOrAway(childId: String? = null): Flow<LoadState<HomeOrAwayChoice?>>

    /** "Try again" on that choice, and reading again what connections are told now. */
    suspend fun refreshHomeOrAway(childId: String? = null)

    /** Sets that choice; [homeOrAway] shows the server's answer. */
    suspend fun setHomeOrAway(
        connectionsMayKnow: Boolean,
        childId: String? = null,
    )

    /** Replaces the caller's alerts with [alerts], whole; answers them as the server keeps them now. */
    suspend fun setPlaceAlerts(alerts: List<PlaceAlert>): List<PlaceAlert>

    /**
     * Searches addresses and named places for [query] in [language] (docs/location/design/redesign.html B.5): only
     * the words go, never a position. A failure answers [AddressSearchOutcome.Failed] rather than throwing.
     */
    suspend fun searchAddresses(
        query: String,
        language: String,
    ): AddressSearchOutcome

    /**
     * Sends [checkIn] to the members it names and, when asked, to the family chat. A recipient who may no longer see
     * the map fails as [isLocationMemberNotAllowed]; posting to a chat that is switched off as [isModuleSwitchedOff],
     * or that the member may not post in as [isModulePermissionTooLow], and nothing is sent then.
     */
    suspend fun sendCheckIn(checkIn: CheckIn)
}

/** Location's QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object LocationQueries {
    const val ROOT = ModuleKeys.LOCATION

    /** Who shares with the caller, and what the caller is shown of each. */
    const val MEMBERS = "$ROOT/members"

    /** The family's map in every look; [map] names one. */
    const val MAP = "$ROOT/map"

    /** Every member's history, whatever the day; [history] names one. */
    const val HISTORY = "$ROOT/history"

    /** The member's own sharing settings, with the days of history kept. */
    const val SHARING = "$ROOT/sharing"

    /** The family's places. */
    const val PLACES = "$ROOT/places"

    /** The caller's own alerts for the places. */
    const val PLACE_ALERTS = "$ROOT/place-alerts"

    /** The caller's own "Connections may know when I'm home", and a Child's; [homeOrAway] names one. */
    const val HOME_OR_AWAY = "$ROOT/home-or-away"

    fun homeOrAway(childId: String?): String = "$HOME_OR_AWAY/${childId ?: "me"}"

    /** The caller's own reminders at a place, with their switch. */
    const val REMINDERS = "$ROOT/reminders"

    fun map(look: MapLook): String = "$MAP/${look.flavor.name.lowercase()}/${look.language}"

    fun history(memberId: String): String = "$HISTORY/$memberId"

    // The day's bounds are midnights in the time zone, so a day in another zone is other positions.
    fun history(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ): String = "${history(memberId)}/$day/${timeZone.id}"
}

/** Whether a history was refused because the member doesn't share with the caller now. */
fun isNotSharedWithYou(cause: Throwable?): Boolean = (cause as? ApiProblemException)?.problem?.type == NOT_SHARED_WITH_YOU_PROBLEM

/**
 * Whether the last load of a history was refused as [isNotSharedWithYou], with nothing loaded or over a path
 * loaded before: the member stopped sharing since, so the screen shows that rather than the stale path.
 */
fun LoadState<*>.isNotSharedWithYou(): Boolean =
    when (this) {
        is LoadState.Content -> isNotSharedWithYou(staleError)
        is LoadState.Error -> isNotSharedWithYou(cause)
        LoadState.Loading -> false
    }

/** Whether deleting a place was refused as it is for its creator, a Parent or an admin only (403). */
fun isForbidden(cause: Throwable?): Boolean = (cause as? ApiProblemException)?.problem?.type == FORBIDDEN_PROBLEM

/** Whether "locate now" was refused because the member has no phone the server can push to (409). */
fun isNoPhoneToReach(cause: Throwable?): Boolean = (cause as? ApiProblemException)?.problem?.type == NO_PHONE_TO_REACH_PROBLEM

/** Whether "locate now" was refused because the caller asked for the member within the last minute (429). */
fun isRateLimited(cause: Throwable?): Boolean = (cause as? ApiProblemException)?.problem?.type == RATE_LIMITED_PROBLEM

/** Whether a check-in was refused because a member picked may no longer see the map, or never could (422). */
fun isLocationMemberNotAllowed(cause: Throwable?): Boolean =
    (cause as? ApiProblemException)?.problem?.type == LOCATION_MEMBER_NOT_ALLOWED_PROBLEM

/** Whether a check-in posted to the family chat was refused because chat is switched off (409). */
fun isModuleSwitchedOff(cause: Throwable?): Boolean = (cause as? ApiProblemException)?.problem?.type == MODULE_SWITCHED_OFF_PROBLEM

/** Whether a check-in posted to the family chat was refused because the member may not post in it (403). */
fun isModulePermissionTooLow(cause: Throwable?): Boolean =
    (cause as? ApiProblemException)?.problem?.type == MODULE_PERMISSION_TOO_LOW_PROBLEM

private const val NOT_SHARED_WITH_YOU_PROBLEM = "/problems/not-shared-with-you"
private const val NO_PHONE_TO_REACH_PROBLEM = "/problems/no-phone-to-reach"
private const val RATE_LIMITED_PROBLEM = "/problems/rate-limited"
private const val FORBIDDEN_PROBLEM = "/problems/forbidden"
private const val LOCATION_MEMBER_NOT_ALLOWED_PROBLEM = "/problems/location-member-not-allowed"
private const val MODULE_SWITCHED_OFF_PROBLEM = "/problems/module-switched-off"
private const val MODULE_PERMISSION_TOO_LOW_PROBLEM = "/problems/module-permission-too-low"

class ApiLocationRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
    membersRepository: MembersRepository,
    private val session: StateFlow<SessionState>,
    private val tokenProvider: TokenProvider,
) : LocationRepository {
    // Made once, so screens collecting them again share one load.
    private val memberLocations: Flow<LoadState<List<MemberLocation>>> =
        queryCache.observe(LocationQueries.MEMBERS) {
            signedInApi
                .api()
                .listLocationMembers()
                .body()
                .members
                .map { it.toMemberLocation() }
        }

    override val membersOnMap: Flow<LoadState<List<MemberOnMap>>> =
        combine(memberLocations, membersRepository.members) { locations, members ->
            bothLoaded(locations, members, ::membersOnMapOf)
        }

    override val sharing: Flow<LoadState<SharingSettings>> =
        queryCache.observe(LocationQueries.SHARING) {
            signedInApi
                .api()
                .getLocationSharing()
                .body()
                .toSharingSettings()
        }

    override val historyDays: Flow<LoadState<Int>> = sharing.map { state -> state.mapContent { it.historyDays } }

    override fun mapSpec(look: MapLook): Flow<LoadState<FamilyMapSpec>> =
        queryCache.observe(LocationQueries.map(look)) {
            val origin = signedIn().server.origin
            signedInApi
                .api()
                .getLocationMap(look.flavor.toApiFlavor(), look.language)
                .body()
                .toFamilyMapSpec(serverOrigin = origin, bearerToken = tokenProvider.bearerToken())
        }

    override fun history(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ): Flow<LoadState<List<PathPoint>>> =
        queryCache.observe(LocationQueries.history(memberId, day, timeZone)) {
            signedInApi
                .api()
                .getLocationHistory(
                    memberId = memberId,
                    from = day.atStartOfDayIn(timeZone),
                    to = day.plus(1, DateTimeUnit.DAY).atStartOfDayIn(timeZone),
                ).body()
                .positions
                .map { it.toPathPoint() }
        }

    override suspend fun refreshMembersOnMap() {
        queryCache.refresh(LocationQueries.MEMBERS)
        queryCache.refresh(MembersQueries.MEMBERS)
    }

    override suspend fun refreshMapSpec(look: MapLook) = queryCache.refresh(LocationQueries.map(look))

    override fun reloadMap() = queryCache.invalidate(LocationQueries.MAP)

    override suspend fun refreshHistory(
        memberId: String,
        day: LocalDate,
        timeZone: TimeZone,
    ) = queryCache.refresh(LocationQueries.history(memberId, day, timeZone))

    override suspend fun refreshSharing() {
        queryCache.refresh(LocationQueries.SHARING)
        queryCache.refresh(MembersQueries.MEMBERS)
    }

    // The answer is the settings whole, so they show without loading again.
    override suspend fun changeSharing(change: SharingChange): SharingSettings {
        val settings =
            signedInApi
                .api()
                .changeLocationSharing(change.toRequest())
                .body()
                .toSharingSettings()
        queryCache.put(LocationQueries.SHARING, settings)
        queryCache.invalidate(LocationQueries.HOME_OR_AWAY)
        reloadReminders()
        return settings
    }

    override suspend fun shareForAWhile(
        memberIds: List<String>,
        until: Instant?,
    ): TemporaryShare {
        val share =
            signedInApi
                .api()
                .createTemporaryShare(CreateTemporaryShareRequest(memberIds, until))
                .body()
                .toTemporaryShare()
        queryCache.invalidate(LocationQueries.HOME_OR_AWAY)
        queryCache.refresh(LocationQueries.SHARING)
        reloadReminders()
        return share
    }

    override suspend fun endTemporaryShare(shareId: String) {
        signedInApi.api().deleteTemporaryShare(shareId)
        queryCache.invalidate(LocationQueries.HOME_OR_AWAY)
        queryCache.refresh(LocationQueries.SHARING)
        reloadReminders()
    }

    /** Whether the member shares decides whether reminders about themselves can work, and no live event tells of it. */
    private fun reloadReminders() = queryCache.invalidate(LocationQueries.REMINDERS)

    // Their newest position goes too: a Parent deleting a Child's sees them leave the map's list.
    override suspend fun deleteHistory(memberId: String) {
        signedInApi.api().deleteLocationHistory(memberId)
        queryCache.invalidate(LocationQueries.history(memberId))
        queryCache.invalidate(LocationQueries.MEMBERS)
        queryCache.invalidate(LocationQueries.HOME_OR_AWAY)
    }

    override suspend fun setWatching(memberIds: List<String>) {
        signedInApi.api().setLocationWatching(SetLocationWatchingRequest(memberIds))
    }

    override suspend fun locate(memberId: String) {
        signedInApi.api().locateLocationMember(memberId)
    }

    override val places: Flow<LoadState<List<Place>>> =
        queryCache.observe(LocationQueries.PLACES) {
            signedInApi
                .api()
                .listLocationPlaces()
                .body()
                .places
                .map { it.toPlace() }
        }

    override val placeAlerts: Flow<LoadState<List<PlaceAlert>>> =
        queryCache.observe(LocationQueries.PLACE_ALERTS) {
            signedInApi
                .api()
                .getLocationPlaceAlerts()
                .body()
                .alerts
                .map { it.toPlaceAlert() }
        }

    override suspend fun refreshPlaces() {
        queryCache.refresh(LocationQueries.PLACES)
        queryCache.refresh(LocationQueries.PLACE_ALERTS)
        queryCache.refresh(LocationQueries.MEMBERS)
    }

    // A place's name shows in the map's lines too ("At School"), so the members load again with the places.
    override suspend fun addPlace(draft: PlaceDraft): Place {
        val place =
            signedInApi
                .api()
                .addLocationPlace(draft.toAddRequest())
                .body()
                .toPlace()
        placesChanged()
        return place
    }

    override suspend fun changePlace(
        placeId: String,
        draft: PlaceDraft,
    ): Place {
        val place =
            signedInApi
                .api()
                .changeLocationPlace(placeId, draft.toChangeRequest())
                .body()
                .toPlace()
        placesChanged()
        return place
    }

    override suspend fun deletePlace(placeId: String) {
        signedInApi.api().deleteLocationPlace(placeId)
        placesChanged()
        queryCache.invalidate(LocationQueries.PLACE_ALERTS)
    }

    override suspend fun setHome(
        placeId: String,
        isHome: Boolean,
    ): Place {
        val api = signedInApi.api()
        val place = (if (isHome) api.markLocationHome(placeId) else api.unmarkLocationHome(placeId)).body().toPlace()
        placesChanged()
        return place
    }

    override fun homeOrAway(childId: String?): Flow<LoadState<HomeOrAwayChoice?>> =
        queryCache.observe(LocationQueries.homeOrAway(childId)) {
            val api = signedInApi.api()
            try {
                (if (childId == null) api.getOwnHomeOrAway() else api.getHomeOrAwayOf(childId)).body().toHomeOrAwayChoice()
            } catch (refused: ApiProblemException) {
                // An older server has no such route; a Child who decides chooses alone.
                if (refused.isNotFound() || (childId != null && isForbidden(refused))) null else throw refused
            }
        }

    override suspend fun refreshHomeOrAway(childId: String?) = queryCache.refresh(LocationQueries.homeOrAway(childId))

    // The answer is the choice whole, so it shows without loading again.
    override suspend fun setHomeOrAway(
        connectionsMayKnow: Boolean,
        childId: String?,
    ) {
        val api = signedInApi.api()
        val request = SetOwnHomeOrAwayRequest(connectionsMayKnow)
        val saved = if (childId == null) api.setOwnHomeOrAway(request) else api.setHomeOrAwayOf(childId, request)
        queryCache.put<HomeOrAwayChoice?>(LocationQueries.homeOrAway(childId), saved.body().toHomeOrAwayChoice())
    }

    // The answer is the list whole, so it shows without loading again.
    override suspend fun setPlaceAlerts(alerts: List<PlaceAlert>): List<PlaceAlert> {
        val saved =
            signedInApi
                .api()
                .setLocationPlaceAlerts(alerts.toAlertsRequest())
                .body()
                .alerts
                .map { it.toPlaceAlert() }
        queryCache.put(LocationQueries.PLACE_ALERTS, saved)
        return saved
    }

    // Cancelling the search goes on as a cancellation, so the caller's next search takes its place.
    override suspend fun searchAddresses(
        query: String,
        language: String,
    ): AddressSearchOutcome =
        try {
            signedInApi
                .api()
                .searchLocationAddresses(query, language)
                .body()
                .toOutcome()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            AddressSearchOutcome.Failed(failure)
        }

    // It stores nothing of its own, so nothing loads again.
    override suspend fun sendCheckIn(checkIn: CheckIn) {
        signedInApi.api().sendLocationCheckIn(checkIn.toRequest())
    }

    private fun placesChanged() {
        queryCache.invalidate(LocationQueries.PLACES)
        queryCache.invalidate(LocationQueries.MEMBERS)
        // The place may be Home, so what connections are told may differ.
        queryCache.invalidate(LocationQueries.HOME_OR_AWAY)
    }

    private fun signedIn(): SessionState.SignedIn = session.value as? SessionState.SignedIn ?: throw NotSignedInException()
}

/**
 * [merge]d from both states once both have loaded, with the older time and either's stale error: what failed
 * first shows, and either still loading keeps the screen loading.
 */
private fun <A, B, R> bothLoaded(
    first: LoadState<A>,
    second: LoadState<B>,
    merge: (A, B) -> R,
): LoadState<R> =
    when {
        first is LoadState.Error -> {
            LoadState.Error(first.cause)
        }

        second is LoadState.Error -> {
            LoadState.Error(second.cause)
        }

        first is LoadState.Content && second is LoadState.Content -> {
            LoadState.Content(
                merge(first.data, second.data),
                minOf(first.loadedAt, second.loadedAt),
                first.staleError ?: second.staleError,
            )
        }

        else -> {
            LoadState.Loading
        }
    }
