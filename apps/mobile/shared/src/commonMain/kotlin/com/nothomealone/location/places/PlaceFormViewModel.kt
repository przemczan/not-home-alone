package com.nothomealone.location.places

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.actsAsAdmin
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.location.data.AddressKind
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
import kotlin.math.roundToInt

/**
 * New place, or Edit place for [placeId] (docs/location/design/redesign.html B.6): the pin stays in the middle of the
 * map while the map moves under it, so the place's centre is wherever the camera is; a [name] of the member's own
 * words, 1 to [PlaceLimits.NAME_MAX_LENGTH] characters once trimmed; one of eight icons, the pin to start with; and a
 * radius from [PlaceLimits.RADIUS_MIN] to [PlaceLimits.RADIUS_MAX] metres, [PlaceLimits.RADIUS_DEFAULT] to start with.
 * A new place [from] a search result starts at its spot with its address shown, its icon from its kind, and a named
 * place's name. An edited place starts as it is.
 */
class PlaceFormViewModel(
    val placeId: String?,
    private val repository: LocationRepository,
    session: StateFlow<SessionState>,
    private val from: NewPlaceFrom = NewPlaceFrom(),
) : ViewModel() {
    /** The name as typed. */
    val name = TextFieldState(if (placeId == null) from.name else "")

    private val local =
        MutableStateFlow(if (placeId == null) LocalState(start = from.point, icon = placeIconFor(from.kind)) else LocalState())
    private val noticeChannel = Channel<PlaceFormNotice>(Channel.BUFFERED)

    /** What the form does once: go on once the place is saved, or say why it couldn't be. */
    val notices: Flow<PlaceFormNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<PlaceFormUiState> =
        combine(repository.places, repository.membersOnMap, session, local) { places, onMap, signedIn, localState ->
            val edited = if (placeId == null) LoadState.Loading else places.mapContent { list -> list.find { it.id == placeId } }
            PlaceFormUiState(
                editing = placeId != null,
                place = edited,
                start =
                    if (placeId != null) {
                        localState.start ?: (edited as? LoadState.Content)?.data?.centre
                    } else {
                        localState.start ?: startOf(onMap, places)
                    },
                address = from.address.takeIf { placeId == null && it.isNotBlank() }?.let { FoundAt(it, from.area, from.kind) },
                icon = localState.icon,
                radiusMeters = localState.radiusMeters,
                centre = localState.centre,
                checked = localState.checked,
                saving = localState.saving,
                canSetUpMap = (signedIn as? SessionState.SignedIn)?.member?.let(::actsAsAdmin) == true,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), PlaceFormUiState(editing = placeId != null))

    init {
        // An edited place starts as it is, once: a reload meanwhile never overwrites what the member changed.
        if (placeId != null) {
            viewModelScope.launch {
                val place = repository.places.mapNotNull { state -> (state as? LoadState.Content)?.data?.find { it.id == placeId } }.first()
                name.setTextAndPlaceCursorAtEnd(place.name)
                local.update {
                    it.copy(start = place.centre, centre = it.centre ?: place.centre, radiusMeters = place.radiusMeters, icon = place.icon)
                }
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

    /** The slider moved: whole tens of metres, within the bounds. */
    fun onRadiusChange(metres: Float) {
        local.update { it.copy(radiusMeters = radiusOf(metres)) }
    }

    /**
     * The map moved under the pin: the place's centre is the camera's. The map tells it only once it framed the
     * start or the member moved it, never its own first view at 0,0: with no start, such as a family's first place
     * with nobody on the map, Save waits for the member to move the map.
     */
    fun onCentreChange(centre: LatLng) {
        local.update { it.copy(centre = centre) }
    }

    /**
     * "Save place" or "Save": with no name, the field says so; with one, the place is saved and
     * [PlaceFormNotice.Saved] tells the screen, or [PlaceFormNotice.Failed] why not. Nothing goes before the map
     * has given the pin's spot, nor twice: once saved, the form stays saving until the screen goes on.
     */
    fun save() {
        local.update { it.copy(checked = true) }
        val trimmed = typedName().take(PlaceLimits.NAME_MAX_LENGTH)
        val state = local.value
        val centre = state.centre
        if (trimmed.isEmpty() || centre == null || state.saving) return
        local.update { it.copy(saving = true) }
        val draft = PlaceDraft(name = trimmed, centre = centre, radiusMeters = state.radiusMeters, icon = state.icon)
        viewModelScope.launch {
            try {
                val saved: Place = if (placeId == null) repository.addPlace(draft) else repository.changePlace(placeId, draft)
                noticeChannel.send(PlaceFormNotice.Saved(saved.id))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (failed: Exception) {
                local.update { it.copy(saving = false) }
                noticeChannel.send(PlaceFormNotice.Failed(failed))
            }
        }
    }

    private fun typedName(): String = "${name.text}".trim()

    private data class LocalState(
        /** Where the camera starts: an edited place's pin; for a new place, null until known. */
        val start: LatLng? = null,
        /** The camera's centre now, where the pin stands; an edited place's pin until the map gives it, else null. */
        val centre: LatLng? = null,
        val icon: PlaceIcon = PlaceIcon.Pin,
        val radiusMeters: Int = PlaceLimits.RADIUS_DEFAULT,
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

/** [metres] as a radius the server takes: whole tens of metres, from [PlaceLimits.RADIUS_MIN] to [PlaceLimits.RADIUS_MAX]. */
fun radiusOf(metres: Float): Int =
    ((metres / RADIUS_STEP).roundToInt() * RADIUS_STEP).coerceIn(PlaceLimits.RADIUS_MIN, PlaceLimits.RADIUS_MAX)

/** The radius moves in tens of metres. */
const val RADIUS_STEP = 10

/**
 * Where a new place starts (LocationNewPlaceRoute): a search result's or a long-press's [point], null for the map's
 * own start; from a search result, its [address], [area] and [kind], the [name] a named place starts with, and the
 * [query] it was found with, which Change goes back to.
 */
data class NewPlaceFrom(
    val point: LatLng? = null,
    val name: String = "",
    val address: String = "",
    val area: String = "",
    val kind: AddressKind? = null,
    val query: String = "",
)

/** The search result a new place is made at, shown over the form with Change: "Puławska 12, Śródmieście, Warszawa". */
data class FoundAt(
    val name: String,
    val area: String,
    val kind: AddressKind?,
)

data class PlaceFormUiState(
    val editing: Boolean = false,
    /** An edited place, Content of null once gone; unused for a new place. */
    val place: LoadState<Place?> = LoadState.Loading,
    /** Where the camera starts: an edited place's pin, else someone on the map, else a place; null leaves the map's own view. */
    val start: LatLng? = null,
    /** The search result a new place is made at; null for an edited place, or one picked on the map. */
    val address: FoundAt? = null,
    val icon: PlaceIcon = PlaceIcon.Pin,
    val radiusMeters: Int = PlaceLimits.RADIUS_DEFAULT,
    /** Where the pin stands: an edited place's pin until the map gives it; for a new place, null until then. */
    val centre: LatLng? = null,
    /** Saved once: a missing name says so. */
    val checked: Boolean = false,
    val saving: Boolean = false,
    val canSetUpMap: Boolean = false,
) {
    /** Whether the form shows: a new place, or an edited one once loaded. */
    val ready: Boolean get() = !editing || (place as? LoadState.Content)?.data != null

    /** Whether Save is on with [name] typed: once the pin stands somewhere and the place has a name. */
    fun canSave(name: CharSequence): Boolean = centre != null && name.isNotBlank()
}

/** What the form does once. */
sealed interface PlaceFormNotice {
    /** The place is saved as [placeId]: the screen goes on. */
    data class Saved(
        val placeId: String,
    ) : PlaceFormNotice

    /** The server refused it, or couldn't be reached: the form stays as it is. */
    data class Failed(
        val cause: Exception,
    ) : PlaceFormNotice
}
