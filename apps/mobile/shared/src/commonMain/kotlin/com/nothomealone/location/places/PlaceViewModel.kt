package com.nothomealone.location.places

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.data.isForbidden
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * A place and the member's own alerts for it (design 4.3): its radius, who added it and who is there now; a row per
 * other member with Location access, with an arrive and a leave switch, greyed while that member doesn't share with
 * the member, as such an alert is kept but sends nothing. A switch shows its new state at once and saves the
 * member's whole list; a refused save says so and shows the list as the server keeps it. Deleting asks first
 * (4.4), and is only offered to the place's creator, a Parent or an admin.
 */
class PlaceViewModel(
    val placeId: String,
    private val repository: LocationRepository,
    membersRepository: MembersRepository,
    session: StateFlow<SessionState>,
    permission: Flow<ModulePermission?>,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<PlaceNotice>(Channel.BUFFERED)

    /** Alert lists are saved one after another, each the whole list as it was made. */
    private val saving = Mutex()
    private var lastSave = 0

    /** Saves up to this one are dropped: one before them failed, and each is built on the one before. */
    private var droppedUpTo = 0

    /** The server's answer to the newest save, which the next change builds on until the loaded list catches up. */
    private var answered: AnsweredAlerts? = null

    /** What the screen tells the member once, or does once, such as going back once the place is deleted. */
    val notices: Flow<PlaceNotice> = noticeChannel.receiveAsFlow()

    /** The member's alerts, every place's, as loaded: a change sends them whole. */
    private val alerts: StateFlow<LoadState<List<PlaceAlert>>> =
        repository.placeAlerts.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LoadState.Loading)

    /** The family's places, as loaded: an alert for one no longer here never goes with a change. */
    private val places: StateFlow<LoadState<List<Place>>> =
        repository.places.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), LoadState.Loading)

    val uiState: StateFlow<PlaceUiState> =
        combine(
            combine(places, alerts, repository.sharing, repository.membersOnMap, membersRepository.members, ::Loaded),
            session,
            permission,
            local,
        ) { loaded, signedIn, modulePermission, localState ->
            val me = (signedIn as? SessionState.SignedIn)?.member
            PlaceUiState(
                place = loaded.details(placeId, me, modulePermission),
                alerts = loaded.alertRows(placeId, me, localState.pending),
                askingToDelete = localState.askingToDelete,
                deleting = localState.deleting,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PlaceUiState())

    /** The family's map in [look], the app's colours and language. */
    fun map(look: MapLook): Flow<LoadState<FamilyMapSpec>> = repository.mapSpec(look)

    /** "Try again" on the map. */
    suspend fun refreshMap(look: MapLook) = repository.refreshMapSpec(look)

    /** "Try again": the places, the member's alerts and who is where. */
    suspend fun refresh() = repository.refreshPlaces()

    /** The Arrives switch of [memberId]'s row turned to [on]. */
    fun onArrive(
        memberId: String,
        on: Boolean,
    ) = changeAlert(memberId) { copy(onArrive = on) }

    /** The Leaves switch of [memberId]'s row turned to [on]. */
    fun onLeave(
        memberId: String,
        on: Boolean,
    ) = changeAlert(memberId) { copy(onLeave = on) }

    /** "Delete the place" in the options: asks first. */
    fun onDelete() = local.update { it.copy(askingToDelete = true) }

    fun onDeleteDismissed() = local.update { it.copy(askingToDelete = false) }

    /** "Delete the place" on the question: the place goes for the whole family, with everyone's alerts for it. */
    fun onDeleteConfirmed() {
        if ((uiState.value.place as? LoadState.Content)?.data == null || local.value.deleting) return
        local.update { it.copy(askingToDelete = false, deleting = true) }
        viewModelScope.launch {
            try {
                repository.deletePlace(placeId)
                noticeChannel.send(PlaceNotice.Deleted)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                noticeChannel.send(PlaceNotice.DeleteFailed(forbidden = isForbidden(failed)))
            } finally {
                local.update { it.copy(deleting = false) }
            }
        }
    }

    /**
     * Saves the member's whole list with [memberId]'s alert for this place [edit]ed, shown at once. An alert with
     * both switches off leaves the list, and so does one for a place no longer in the family's list, which the
     * server would refuse the whole list for. A later change builds on the one before and waits for it, and the
     * screen shows the newest change until it is saved; a refused one drops the changes after it, built on it,
     * and the list loads again as the server keeps it.
     */
    private fun changeAlert(
        memberId: String,
        edit: PlaceAlert.() -> PlaceAlert,
    ) {
        val loaded = alerts.value as? LoadState.Content ?: return
        val current = local.value.pending ?: answered?.takeIf { it.over == loaded }?.alerts ?: loaded.data
        val known = (places.value as? LoadState.Content)?.data?.mapTo(HashSet()) { it.id }
        val changed = changedAlerts(current.filter { known == null || it.placeId in known }, placeId, memberId, edit)
        val save = ++lastSave
        local.update { it.copy(pending = changed) }
        viewModelScope.launch {
            val failed =
                saving.withLock {
                    if (save <= droppedUpTo) return@withLock false
                    try {
                        val saved = repository.setPlaceAlerts(changed)
                        if (save == lastSave) {
                            answered = AnsweredAlerts(alerts.value, saved)
                            local.update { it.copy(pending = null) }
                        }
                        false
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        droppedUpTo = lastSave
                        answered = null
                        local.update { it.copy(pending = null) }
                        true
                    }
                }
            if (failed) {
                noticeChannel.send(PlaceNotice.AlertsFailed)
                repository.refreshPlaces()
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/**
 * [alerts] with the alert of [memberId] at [placeId] [edit]ed in its place, or added at the end; one left with both
 * switches off is taken out.
 */
internal fun changedAlerts(
    alerts: List<PlaceAlert>,
    placeId: String,
    memberId: String,
    edit: PlaceAlert.() -> PlaceAlert,
): List<PlaceAlert> {
    val isIt: (PlaceAlert) -> Boolean = { it.placeId == placeId && it.memberId == memberId }
    val existing = alerts.find(isIt)
    val changed = (existing ?: PlaceAlert(placeId, memberId, onArrive = false, onLeave = false)).edit()
    val kept = changed.takeIf { it.onArrive || it.onLeave }
    return if (existing == null) {
        alerts + listOfNotNull(kept)
    } else {
        alerts.mapNotNull { if (isIt(it)) kept else it }
    }
}

/** The server's answer to a save, [alerts], while the loaded list is still [over], the one before it came. */
private class AnsweredAlerts(
    val over: LoadState<List<PlaceAlert>>,
    val alerts: List<PlaceAlert>,
)

/** What the place screen draws from, once each is in. */
private data class Loaded(
    val places: LoadState<List<Place>>,
    val alerts: LoadState<List<PlaceAlert>>,
    val sharing: LoadState<SharingSettings>,
    val onMap: LoadState<List<MemberOnMap>>,
    val family: LoadState<List<Member>>,
) {
    /** The place with who added it and who is there now; Content of null once the list is in without it. */
    fun details(
        placeId: String,
        me: SignedInMember?,
        permission: ModulePermission?,
    ): LoadState<PlaceDetails?> =
        both(places, family) { list, members ->
            list.find { it.id == placeId }?.let { place ->
                val canEdit = permission == ModulePermission.Edit
                PlaceDetails(
                    place = place,
                    addedBy = members.find { it.id == place.createdBy && it.state != MemberState.Removed },
                    hereNow = hereNow(placeId),
                    mayEdit = canEdit,
                    isHome = place.isHome == true,
                    mayDelete = canEdit && me != null && (place.createdBy == me.id || me.role == MemberRole.Parent || me.isAdmin),
                )
            }
        }

    /** Whom the map has at the place now: only the others it shows, sharing with the member. */
    private fun hereNow(placeId: String): List<MemberOnMap> =
        (onMap as? LoadState.Content)
            ?.data
            .orEmpty()
            .filter { !it.isYou && it.onMap && (it.latest?.placeName as? PlaceName.AtPlace)?.placeId == placeId }

    /**
     * A row per other member, not removed, with Location access, in the family's order, with the member's alert
     * about them at [placeId], [pending] while a change is saved. Until the map's list is in, everyone counts as
     * sharing, rather than grey a row by mistake.
     */
    fun alertRows(
        placeId: String,
        me: SignedInMember?,
        pending: List<PlaceAlert>?,
    ): LoadState<List<AlertRow>> =
        both(both(alerts, sharing) { a, s -> a to s }, family) { (loadedAlerts, settings), members ->
            val shown = pending ?: loadedAlerts
            val located = (onMap as? LoadState.Content)?.data?.associateBy { it.member.id }
            alerted(members, settings, me?.id)
                .map { member ->
                    val alert = shown.find { it.placeId == placeId && it.memberId == member.id }
                    AlertRow(
                        member = member,
                        sharesWithYou = located == null || located[member.id]?.sharesWithYou == true,
                        onArrive = alert?.onArrive == true,
                        onLeave = alert?.onLeave == true,
                    )
                }
        }

    private val MemberOnMap.sharesWithYou: Boolean
        get() = sharing == SharingState.Sharing || sharing == SharingState.LocationOff
}

/** [merge]d from both once both loaded, with the older time and either's stale error; the first failure shows. */
private fun <A, B, R> both(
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
            LoadState.Content(merge(first.data, second.data), minOf(first.loadedAt, second.loadedAt), first.staleError ?: second.staleError)
        }

        else -> {
            LoadState.Loading
        }
    }

private data class LocalState(
    /** The member's alerts with a change on its way, shown as made. */
    val pending: List<PlaceAlert>? = null,
    val askingToDelete: Boolean = false,
    val deleting: Boolean = false,
)

data class PlaceUiState(
    /** Content of null: the place is gone, deleted or never there. */
    val place: LoadState<PlaceDetails?> = LoadState.Loading,
    val alerts: LoadState<List<AlertRow>> = LoadState.Loading,
    /** "Delete School?" is asked. */
    val askingToDelete: Boolean = false,
    /** The delete is on its way. */
    val deleting: Boolean = false,
)

data class PlaceDetails(
    val place: Place,
    /** Null for a member removed since. */
    val addedBy: Member?,
    /** Who the map has at the place now, with their newest positions. */
    val hereNow: List<MemberOnMap>,
    /** Edit on Location: "Edit the place" shows. */
    val mayEdit: Boolean,
    /** The place's creator, a Parent or an admin, with edit: "Delete the place" shows. */
    val mayDelete: Boolean,
    /** Marked as the family's Home; everyone sees it, and only a Parent changes it. */
    val isHome: Boolean = false,
)

/** One person's row of "Your alerts". */
data class AlertRow(
    val member: Member,
    /** Whether they share with the member now; if not, the row is greyed, its alerts kept but sending nothing. */
    val sharesWithYou: Boolean,
    val onArrive: Boolean,
    val onLeave: Boolean,
) {
    /** How many of its two chips are on. */
    val alertsOn: Int get() = (if (onArrive) 1 else 0) + (if (onLeave) 1 else 0)
}

/** What the place screen tells the member once, or does once. */
sealed interface PlaceNotice {
    /** The place is deleted: the screen goes back. */
    data object Deleted : PlaceNotice

    /** The delete was refused: [forbidden] when it isn't the member's to delete, else the server or the connection. */
    data class DeleteFailed(
        val forbidden: Boolean,
    ) : PlaceNotice

    /** "Couldn't save your alerts.": the switches show as before. */
    data object AlertsFailed : PlaceNotice
}
