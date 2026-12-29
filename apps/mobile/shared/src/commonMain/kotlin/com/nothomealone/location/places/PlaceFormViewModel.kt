package com.nothomealone.location.places

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.ConnectionsChoiceRepository
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MapLook
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceDraft
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceLimits
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * New place, or Edit the place for [placeId]: its centre, picked by moving the map under a pin; a [name] of the member's
 * own words, 1 to [PlaceLimits.NAME_MAX_LENGTH] characters once trimmed; one of eight icons, the pin to start with; and
 * a radius from [PlaceLimits.RADIUS_MIN] to [PlaceLimits.RADIUS_MAX] metres, [PlaceLimits.RADIUS_DEFAULT] to start with.
 * A new place [from] a search result starts at its spot with its address shown, its icon from its kind, and a named
 * place's name. An edited place starts as it is. A Parent also ticks it there for connections, which [startsTicked] turns
 * on from the start, as choosing a place for connections does.
 */
class PlaceFormViewModel(
    val placeId: String?,
    private val repository: LocationRepository,
    connections: ConnectionsChoiceRepository,
    session: StateFlow<SessionState>,
    private val from: NewPlaceFrom = NewPlaceFrom(),
    private val startsTicked: Boolean = false,
) : ViewModel() {
    /** The name as typed. */
    val name = TextFieldState(if (placeId == null) from.name else "")

    private val local =
        MutableStateFlow(
            if (placeId == null) {
                LocalState(PlaceFormValues(from.name, from.point, PlaceLimits.RADIUS_DEFAULT, placeIconFor(from.kind)))
            } else {
                LocalState()
            },
        )
    private val noticeChannel = Channel<PlaceFormNotice>(Channel.BUFFERED)

    /** What the form does once: go on once the place is saved, or say why it couldn't be. */
    val notices: Flow<PlaceFormNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<PlaceFormUiState> =
        combine(
            repository.places,
            repository.membersOnMap,
            session,
            local,
            connections.choice(),
        ) { places, onMap, signedIn, localState, choice ->
            val edited = if (placeId == null) LoadState.Loading else places.mapContent { list -> list.find { it.id == placeId } }
            val me = (signedIn as? SessionState.SignedIn)?.member
            PlaceFormUiState(
                editing = placeId != null,
                place = edited,
                start = localState.centre ?: if (placeId == null) startOf(onMap, places) else null,
                // Moved elsewhere, the place is no longer at the address found.
                address =
                    listOf(from.address, from.area)
                        .filter { it.isNotBlank() }
                        .joinToString(", ")
                        .takeIf { from.address.isNotBlank() && localState.centre == from.point },
                icon = localState.icon,
                radiusMeters = localState.radiusMeters,
                tick = if (me?.role == MemberRole.Parent) connectionsTick(places, choice, localState.ticked) else null,
                centre = localState.centre,
                original = localState.original,
                checked = localState.checked,
                saving = localState.saving,
                canSetUpMap = me?.let(::actsAsAdmin) == true,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PlaceFormUiState(editing = placeId != null))

    init {
        // An edited place starts as it is, once: a reload meanwhile never overwrites what the member changed.
        if (placeId != null) {
            viewModelScope.launch {
                val place = repository.places.mapNotNull { state -> (state as? LoadState.Content)?.data?.find { it.id == placeId } }.first()
                name.setTextAndPlaceCursorAtEnd(place.name)
                local.value = LocalState(PlaceFormValues(place.name, place.centre, place.radiusMeters, place.icon))
            }
        }
    }

    /** The family's map in [look], the app's colours and language. */
    fun map(look: MapLook): Flow<LoadState<FamilyMapSpec>> = repository.mapSpec(look)

    /** "Try again" on the map. */
    suspend fun refreshMap(look: MapLook) = repository.refreshMapSpec(look)

    /** "Try again" on an edited place that didn't load. */
    suspend fun refresh() = repository.refreshPlaces()

    /** One of the eight icons picked. */
    fun onIconChange(icon: PlaceIcon) {
        local.update { it.copy(icon = icon) }
    }

    /** A step [larger] or smaller around the place, within the bounds. */
    fun onRadiusStep(larger: Boolean) {
        local.update { it.copy(radiusMeters = nextRadius(it.radiusMeters, larger)) }
    }

    /** "Connections may know about this place" turned on or off; it goes with Save. */
    fun onTickChange(ticked: Boolean) {
        local.update { it.copy(ticked = ticked) }
    }

    /** "Use this spot": the place's centre is where the pin stood. */
    fun onSpotPicked(centre: LatLng) {
        local.update { it.copy(centre = centre) }
    }

    /**
     * The place's tick for connections; null while that isn't known, and where the server is older than ticks. Until the
     * Parent switches it, it follows the server, so a tick another Parent changes meanwhile isn't changed back.
     */
    private fun connectionsTick(
        places: LoadState<List<Place>>,
        choice: LoadState<ConnectionsChoice?>,
        picked: Boolean?,
    ): ConnectionsTick? {
        val list = (places as? LoadState.Content)?.data ?: return null
        // A family with no place yet doesn't show whether its server knows ticks, but the choice about them does.
        if (list.none { it.connectionsMayKnow != null } && (choice as? LoadState.Content)?.data == null) return null
        val saved = list.any { it.id == placeId && it.connectionsMayKnow == true }
        val startedAs = saved || startsTicked
        return ConnectionsTick(ticked = picked ?: startedAs, saved = saved, startedAs = startedAs)
    }

    /**
     * "Save the place" or "Save the changes": with no name, the field says so; with one, the place is saved and
     * [PlaceFormNotice.Saved] tells the screen, or [PlaceFormNotice.Failed] why not. Nothing goes before a
     * spot is picked, nor twice: once saved, the form stays saving until the screen goes on. An untick goes before the
     * rest and a tick after it, so members aren't also told that a ticked place moved. When a tick can't be saved, an
     * edited place's form stays, and a new place, added by then, opens and says so.
     */
    fun save() {
        local.update { it.copy(checked = true) }
        val trimmed = typedName().take(PlaceLimits.NAME_MAX_LENGTH)
        val state = local.value
        val centre = state.centre
        if (trimmed.isEmpty() || centre == null || state.saving) return
        local.update { it.copy(saving = true) }
        val tick = uiState.value.tick?.toSave
        val draft = PlaceDraft(name = trimmed, centre = centre, radiusMeters = state.radiusMeters, icon = state.icon)
        viewModelScope.launch {
            try {
                if (placeId != null && tick == false && !tickSaved(placeId, ticked = false)) {
                    tickFailed()
                    return@launch
                }
                val saved: Place = if (placeId == null) repository.addPlace(draft) else repository.changePlace(placeId, draft)
                val ticked = tick != true || tickSaved(saved.id, ticked = true)
                if (ticked || placeId == null) {
                    noticeChannel.send(PlaceFormNotice.Saved(saved.id, notTicked = !ticked))
                } else {
                    // The rest is saved, so only the tick is left to lose.
                    local.update { it.copy(original = PlaceFormValues(trimmed, centre, state.radiusMeters, state.icon)) }
                    tickFailed()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                local.update { it.copy(saving = false) }
                noticeChannel.send(PlaceFormNotice.Failed(failed))
            }
        }
    }

    private suspend fun tickSaved(
        placeId: String,
        ticked: Boolean,
    ): Boolean =
        try {
            repository.setConnectionsMayKnow(placeId, ticked)
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }

    private suspend fun tickFailed() {
        local.update { it.copy(saving = false) }
        noticeChannel.send(PlaceFormNotice.TickFailed)
    }

    private fun typedName(): String = "${name.text}".trim()

    private data class LocalState(
        /** What the form started with; null until an edited place loaded. */
        val original: PlaceFormValues? = null,
        /** Where the place is; null for a new place until a spot is picked. */
        val centre: LatLng? = original?.centre,
        val icon: PlaceIcon = original?.icon ?: PlaceIcon.Pin,
        val radiusMeters: Int = original?.radiusMeters ?: PlaceLimits.RADIUS_DEFAULT,
        /** Whether connections may know about it, once switched. */
        val ticked: Boolean? = null,
        /** Saved once: a missing name says so from now on. */
        val checked: Boolean = false,
        val saving: Boolean = false,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** Where a new place's map starts: at someone else the map shows, else at one of the family's places; null for neither. */
private fun startOf(
    onMap: LoadState<List<MemberOnMap>>,
    places: LoadState<List<Place>>,
): LatLng? =
    (onMap as? LoadState.Content)
        ?.data
        ?.firstNotNullOfOrNull { member -> member.latest?.position?.takeIf { !member.isYou && member.onMap } }
        ?: (places as? LoadState.Content)?.data?.firstOrNull()?.centre

/** The next radius up or down from [metres]: a multiple of [RADIUS_STEP], within what the server takes. */
internal fun nextRadius(
    metres: Int,
    larger: Boolean,
): Int {
    val next = if (larger) metres / RADIUS_STEP + 1 else (metres - 1) / RADIUS_STEP
    return (next * RADIUS_STEP).coerceIn(PlaceLimits.RADIUS_MIN, PlaceLimits.RADIUS_MAX)
}

private const val RADIUS_STEP = 50

/**
 * Where a new place starts (LocationNewPlaceRoute): a search result's or a long-press's [point], null to pick it on the
 * map; from a search result, its [address], [area] and [kind], and the [name] a named place starts with.
 */
data class NewPlaceFrom(
    val point: LatLng? = null,
    val name: String = "",
    val address: String = "",
    val area: String = "",
    val kind: AddressKind? = null,
)

/** What a place's form holds. */
data class PlaceFormValues(
    val name: String,
    val centre: LatLng?,
    val radiusMeters: Int,
    val icon: PlaceIcon,
)

/** "Connections may know about this place" in a place's form. */
data class ConnectionsTick(
    val ticked: Boolean,
    /** How the server keeps it; false for a new place. */
    val saved: Boolean = false,
    /** How the form started. */
    val startedAs: Boolean = saved,
) {
    /** What Save changes it to; null to leave it. */
    val toSave: Boolean? get() = ticked.takeIf { it != saved }
}

/** What saving the form tells the members who let connections know, or stops connections knowing. */
enum class TickNews { Ticked, Unticked, Moved, Resized }

data class PlaceFormUiState(
    val editing: Boolean = false,
    /** An edited place, Content of null once gone; unused for a new place. */
    val place: LoadState<Place?> = LoadState.Loading,
    /** Where the map starts: at the place's centre, else someone on the map, else a place; null leaves the map's own view. */
    val start: LatLng? = null,
    /** The address found a new place is at, "Chmielna 12, Warszawa"; null for an edited place, or one picked on the map. */
    val address: String? = null,
    val icon: PlaceIcon = PlaceIcon.Pin,
    val radiusMeters: Int = PlaceLimits.RADIUS_DEFAULT,
    /** The place's tick for connections, for a Parent; null for anyone else and on an older server. */
    val tick: ConnectionsTick? = null,
    /** Where the place is; null for a new place until a spot is picked. */
    val centre: LatLng? = null,
    /** What the form started with; null until an edited place loaded. */
    val original: PlaceFormValues? = null,
    /** Saved once: a missing name says so. */
    val checked: Boolean = false,
    val saving: Boolean = false,
    val canSetUpMap: Boolean = false,
) {
    /** Whether the form shows: a new place, or an edited one once loaded. */
    val ready: Boolean get() = !editing || (place as? LoadState.Content)?.data != null

    /** Whether Save is on with [name] typed: once the place is somewhere and has a name. */
    fun canSave(name: CharSequence): Boolean = centre != null && name.isNotBlank()

    /** Whether leaving now, with [name] typed, would lose something. */
    fun hasChanges(name: CharSequence): Boolean =
        (original != null && original != PlaceFormValues("$name".trim(), centre, radiusMeters, icon)) ||
            (tick != null && tick.ticked != tick.startedAs)

    /** What saving now means to the members who let connections know; null for nothing. */
    val tickNews: TickNews?
        get() =
            when {
                tick == null -> null
                tick.toSave == true -> TickNews.Ticked
                tick.toSave == false -> TickNews.Unticked
                !tick.ticked || original == null -> null
                centre != original.centre -> TickNews.Moved
                radiusMeters != original.radiusMeters -> TickNews.Resized
                else -> null
            }
}

/** What the form does once. */
sealed interface PlaceFormNotice {
    /** The place is saved as [placeId]: the screen goes on, saying so when a new place couldn't be ticked for connections. */
    data class Saved(
        val placeId: String,
        val notTicked: Boolean = false,
    ) : PlaceFormNotice

    /** The place's tick for connections couldn't be changed: the form stays, to try again. */
    data object TickFailed : PlaceFormNotice

    /** The server refused it, or couldn't be reached: the form stays as it is. */
    data class Failed(
        val cause: Exception,
    ) : PlaceFormNotice
}
