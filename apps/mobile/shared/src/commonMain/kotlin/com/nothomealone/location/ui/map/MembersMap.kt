package com.nothomealone.location.ui.map

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapYou
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_you_dot
import com.nothomealone.resources.location_phone_you_dot_not_sharing
import com.nothomealone.resources.location_phone_you_dot_paused
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.PersistentSheetState
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * A card opens at the middle stop and, as it closes, the sheet goes back to the stop it was at before (location-fixes
 * design 1.3). Another card opening over one leaves the sheet where it is, as does a card open already as the map comes
 * back, such as after rotation, where the sheet keeps its own stop.
 */
@Composable
internal fun CardStops(
    sheet: PersistentSheetState,
    cardOpen: Boolean,
) {
    var wasOpen by rememberSaveable { mutableStateOf(cardOpen) }
    var before by rememberSaveable { mutableStateOf<SheetStop?>(null) }
    LaunchedEffect(sheet, cardOpen) {
        if (cardOpen == wasOpen) return@LaunchedEffect
        wasOpen = cardOpen
        if (cardOpen) {
            before = sheet.currentStop
            sheet.moveTo(SheetStop.Middle)
        } else {
            before?.let { stop ->
                before = null
                sheet.moveTo(stop)
            }
        }
    }
}

/**
 * What the camera was asked to show last: everyone, as the map opens, a card closes or "Show everyone" is tapped; the
 * person whose card opened, or the place's circle whole; or the member's own dot, as "Your location" is tapped. Each
 * tap frames again, though the member panned since.
 */
@Stable
internal class MapCamera {
    private var asked by mutableStateOf<Asked>(Asked.Everyone(0))

    fun showEveryone() {
        asked = Asked.Everyone(asked.taps + 1)
    }

    fun showYou() {
        asked = Asked.You(asked.taps + 1)
    }

    fun follow(
        memberId: String?,
        placeId: String?,
    ) {
        asked =
            when {
                memberId != null -> Asked.Member(memberId, asked.taps)
                placeId != null -> Asked.Place(placeId, asked.taps)
                else -> Asked.Everyone(asked.taps + 1)
            }
    }

    /** The camera's focus in [uiState]: what was asked, or everyone while it isn't on the map. */
    fun focus(uiState: LocationMapUiState): MapFocus =
        when (val shown = asked) {
            is Asked.Member -> {
                // Keyed by the person, so the camera follows a pick, never their moves.
                uiState.selected
                    ?.takeIf { it.onMap }
                    ?.latest
                    ?.position
                    ?.let { MapFocus.On(it, key = shown.memberId) } ?: MapFocus.Everything(shown.taps)
            }

            is Asked.Place -> {
                uiState.openPlace?.let { place ->
                    MapFocus.Area(place.centre, place.radiusMeters.toDouble(), key = "place-${place.id}")
                } ?: MapFocus.Everything(shown.taps)
            }

            is Asked.You -> {
                uiState.yourDot?.let { MapFocus.On(it.position, key = "you-${shown.taps}") } ?: MapFocus.Everything(shown.taps)
            }

            is Asked.Everyone -> {
                MapFocus.Everything(shown.taps)
            }
        }

    private sealed interface Asked {
        /** How many times a button asked, so each tap frames again. */
        val taps: Int

        data class Everyone(
            override val taps: Int,
        ) : Asked

        data class You(
            override val taps: Int,
        ) : Asked

        data class Member(
            val memberId: String,
            override val taps: Int,
        ) : Asked

        data class Place(
            val placeId: String,
            override val taps: Int,
        ) : Asked
    }
}

/**
 * A [MapCamera] that follows the person whose card opens, [selectedMemberId], or frames the place whose card opens,
 * [openPlaceId], and frames everyone again as either closes.
 */
@Composable
internal fun rememberMapCamera(
    selectedMemberId: String?,
    openPlaceId: String?,
): MapCamera {
    val camera = remember { MapCamera() }
    LaunchedEffect(camera, selectedMemberId, openPlaceId) { camera.follow(selectedMemberId, openPlaceId) }
    return camera
}

/**
 * The map with the family's places, the member's own dot and a named marker for everyone else on it, its camera on
 * [focus] in the part [covered] leaves; a long-press tells [onLongPress] where, when given.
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
    onSelect: (memberId: String) -> Unit,
    onLongPress: ((LatLng) -> Unit)?,
) {
    val members = (uiState.members as? LoadState.Content)?.data
    val pins = members?.let { memberPins(it, uiState.selectedMemberId, now, uiState.locatingIds) }.orEmpty()
    val placeColour = NhaTheme.colors.info
    FamilyMap(
        spec = spec,
        markers = pins.map { it.toMarker() },
        you = uiState.you?.let { you -> uiState.yourDot?.toMapYou(you.member.id, you.member.colour) },
        focus = focus,
        onMarkerClick = onSelect,
        places = uiState.places.map { MapPlace(it.id, it.centre, it.radiusMeters.toDouble(), placeColour, it.name, it.icon) },
        onLongPress = onLongPress,
        contentPadding = covered,
        onLoadFailed = onLoadFailed,
        renderers = renderers,
        modifier = Modifier.fillMaxSize().testTag("location-map"),
    )
}

@Composable
private fun MemberPin.toMarker(): MapMarker =
    MapMarker(
        id = memberId,
        position = position,
        accuracyMeters = accuracyMeters,
        initials = initials(name),
        colour = memberColor(colour).color,
        name = name,
        selected = selected,
        stale = faded,
        locating = locating,
    )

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
