package com.nothomealone.location.places

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.ConnectionsChoiceRepository
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

/**
 * The list of places: the family's places, each with which of the member's own alerts are on for it, minding only the
 * people a place's screen has a row for, and whether the member may add one, which needs edit on Location. A Parent with
 * it is also asked to choose a place for connections while one asks and none is ticked.
 */
class PlacesViewModel(
    private val repository: LocationRepository,
    membersRepository: MembersRepository,
    connections: ConnectionsChoiceRepository,
    session: StateFlow<SessionState>,
    permission: Flow<ModulePermission?>,
) : ViewModel() {
    val uiState: StateFlow<PlacesUiState> =
        combine(
            combine(repository.places, repository.membersOnMap, connections.choice(), ::Triple),
            repository.placeAlerts,
            repository.sharing,
            membersRepository.members,
            combine(session, permission, ::Pair),
        ) { (places, onMap, choice), alerts, sharing, members, (signedIn, modulePermission) ->
            val loadedAlerts = (alerts as? LoadState.Content)?.data
            val settings = (sharing as? LoadState.Content)?.data
            val family = (members as? LoadState.Content)?.data
            val located = (onMap as? LoadState.Content)?.data.orEmpty()
            val signedInMember = (signedIn as? SessionState.SignedIn)?.member
            val me = signedInMember?.id
            // Known once the alerts, the settings and the family list are all in.
            val shown = if (settings != null && family != null) alerted(family, settings, me).mapTo(HashSet()) { it.id } else null
            val alertsOf = { placeId: String ->
                if (loadedAlerts != null &&
                    shown != null
                ) {
                    placeAlertsOf(placeId, loadedAlerts, shown)
                } else {
                    null
                }
            }
            val canEdit = modulePermission == ModulePermission.Edit
            PlacesUiState(
                places =
                    places.mapContent { list ->
                        list.map { PlaceRow(it, alertsOf(it.id), hereNow(it.id, located)) }
                    },
                canEdit = canEdit,
                noneTicked =
                    canEdit &&
                        signedInMember?.role == MemberRole.Parent &&
                        (choice as? LoadState.Content)
                            ?.data
                            ?.connections
                            .orEmpty()
                            .isNotEmpty() &&
                        (places as? LoadState.Content)?.data?.none { it.connectionsMayKnow == true } == true,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PlacesUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refreshPlaces()

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class PlacesUiState(
    val places: LoadState<List<PlaceRow>> = LoadState.Loading,
    /** Edit on Location: places can be added. */
    val canEdit: Boolean = false,
    /** For a Parent who may tick one: a connection asks where members are, and no place is ticked for it. */
    val noneTicked: Boolean = false,
)

/** Which of the member's alerts are on for a place, about anyone. */
data class PlaceAlertsOn(
    val arrive: Boolean,
    val leave: Boolean,
)

/** A place in the list, with the member's [alerts] for it; null while those or whom they are about don't load. */
data class PlaceRow(
    val place: Place,
    val alerts: PlaceAlertsOn?,
    /** Who the map has at the place now, the others only, in the map's order. */
    val hereNow: List<Member> = emptyList(),
)

/** Whom [located] has at [placeId] now: only the others the map shows, sharing with the member. */
internal fun hereNow(
    placeId: String,
    located: List<MemberOnMap>,
): List<Member> =
    located
        .filter { !it.isYou && it.onMap && (it.latest?.placeName as? PlaceName.AtPlace)?.placeId == placeId }
        .map { it.member }

/**
 * Which of the member's switches are on for [placeId]. Only alerts about [memberIds] matter, those the place's screen
 * has a row for ([alerted]); one about a member removed or without Location access is kept but shows nowhere.
 */
fun placeAlertsOf(
    placeId: String,
    alerts: List<PlaceAlert>,
    memberIds: Set<String>,
): PlaceAlertsOn {
    val about = alerts.filter { it.placeId == placeId && it.memberId in memberIds }
    return PlaceAlertsOn(arrive = about.any { it.onArrive }, leave = about.any { it.onLeave })
}

/** Whom the member's alerts can be about, a row each on a place's screen: every other member, not removed, with Location access. */
internal fun alerted(
    members: List<Member>,
    settings: SharingSettings,
    meId: String?,
): List<Member> = members.filter { it.id != meId && it.state != MemberState.Removed && it.id in settings.membersWithAccess }
