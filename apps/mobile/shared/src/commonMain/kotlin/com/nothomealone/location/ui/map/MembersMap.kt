package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapFace
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.phone.joinNames
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_family_map_out_of_date
import com.nothomealone.resources.location_phone_family_map_selected
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.resources.location_phone_you_dot
import com.nothomealone.resources.location_phone_you_dot_not_sharing
import com.nothomealone.resources.location_phone_you_dot_paused
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * What the camera of the family map was asked to show last: everyone, as the map opens, or the member's own dot. Each
 * tap frames again, though the member panned since.
 */
@Stable
internal class FamilyCamera {
    private var taps by mutableStateOf(0)

    /** Whether the member's own dot was asked for last. */
    var showsYou by mutableStateOf(false)
        private set

    fun showEveryone() {
        showsYou = false
        taps++
    }

    fun showYou() {
        showsYou = true
        taps++
    }

    /** The camera's focus: what was asked, with the member's own dot at [you]. */
    fun focus(you: LatLng?): MapFocus = you?.takeIf { showsYou }?.let { MapFocus.On(it, key = "you-$taps") } ?: MapFocus.Everything(taps)
}

/** [position], or where it was last while there is none: a marker that vanishes for a while doesn't move the camera. */
@Composable
internal fun rememberLastKnown(position: LatLng?): LatLng? {
    var last by remember { mutableStateOf(position) }
    SideEffect { if (position != null) last = position }
    return position ?: last
}

/**
 * The map with the family's places, the member's own dot and a named marker for everyone else on it, its camera on
 * [focus] in the part [covered] leaves. Those at one place share a marker, but never [selectedMemberId]. A tap on a
 * marker names it to [onMarkerClick] ([MarkerGroup.id]), one beside them calls [onMapTap], and a long-press tells
 * [onLongPress] where, when given.
 */
@Composable
internal fun MembersMap(
    spec: FamilyMapSpec,
    uiState: LocationMapUiState,
    now: Instant,
    renderers: FamilyMapRenderers,
    focus: MapFocus,
    covered: PaddingValues,
    onLoadFailed: () -> Unit,
    onMarkerClick: (markerId: String) -> Unit,
    onMapTap: () -> Unit,
    onLongPress: ((LatLng) -> Unit)? = null,
    selectedMemberId: String? = null,
) {
    val members = (uiState.members as? LoadState.Content)?.data
    val pins = members?.let { memberPins(it, selectedMemberId, now, uiState.locatingIds) }.orEmpty()
    val placeColour = NhaTheme.colors.info
    FamilyMap(
        spec = spec,
        markers = markerGroups(pins).map { it.toMarker(uiState) },
        you = uiState.you?.let { you -> uiState.yourDot?.toMapYou(you.member.id, you.member.colour) },
        focus = focus,
        onMarkerClick = onMarkerClick,
        onMapTap = onMapTap,
        places = uiState.places.map { MapPlace(it.id, it.centre, it.radiusMeters.toDouble(), placeColour, it.name, it.icon) },
        onLongPress = onLongPress,
        contentPadding = covered,
        onLoadFailed = onLoadFailed,
        renderers = renderers,
        modifier = Modifier.fillMaxSize().testTag("location-map"),
    )
}

/** One person's marker under their name, or everyone's at a place under the place's. */
@Composable
private fun MarkerGroup.toMarker(uiState: LocationMapUiState): MapMarker {
    val first = pins.first()
    val place = first.placeId?.let(uiState::place)?.name
    return MapMarker(
        id = id,
        position = first.position,
        accuracyMeters = first.accuracyMeters,
        initials = initials(first.name),
        colour = memberColor(first.colour).color,
        label = markerLabel(pins.map { it.name }, place, first.selected, first.faded),
        name = if (shared) place.orEmpty() else first.name,
        selected = first.selected,
        stale = first.faded,
        locating = pins.any { it.locating },
        others = pins.drop(1).map { MapFace(initials(it.name), memberColor(it.colour).color) },
    )
}

/** What screen readers say for a marker: the [names] there, the [place], and that it is [selected] or [stale]. */
@Composable
internal fun markerLabel(
    names: List<String>,
    place: String?,
    selected: Boolean,
    stale: Boolean = false,
): String =
    listOfNotNull(
        joinNames(names) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) },
        place,
        if (selected) stringResource(Res.string.location_phone_family_map_selected) else null,
        if (stale) stringResource(Res.string.location_phone_family_map_out_of_date) else null,
    ).joinToString()

/** The member's own dot: in their colour while their family sees them, grey and named so otherwise (design 1.5). */
@Composable
private fun YourDot.toMapYou(
    memberId: String,
    colour: String,
): MapYou =
    MapYou(
        id = memberId,
        position = position,
        accuracyMeters = accuracyMeters,
        colour = if (seenByFamily) memberColor(colour).color else NhaTheme.colors.subtleForeground,
        label =
            stringResource(
                when (sharing) {
                    SharingState.Sharing -> Res.string.location_phone_you_dot
                    SharingState.Paused -> Res.string.location_phone_you_dot_paused
                    else -> Res.string.location_phone_you_dot_not_sharing
                },
            ),
    )
