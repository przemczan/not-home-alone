package com.nothomealone.location

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderer
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapCamera
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.map.MapPlace
import com.nothomealone.location.map.MapYou
import com.nothomealone.location.map.PlainFamilyMap
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.places.AlertRow
import com.nothomealone.location.places.PlaceDetails
import com.nothomealone.location.places.PlaceRow
import com.nothomealone.location.places.PlaceUiState
import com.nothomealone.location.places.PlacesUiState
import com.nothomealone.location.places.hereNow
import com.nothomealone.location.places.placeAlertsOf
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.mapMembersOf
import com.nothomealone.location.ui.map.yourDotOf
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.LocalSignedInMember
import com.nothomealone.shell.mainTabs
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode

/** The map as the tests draw it, without a map engine: the plain renderer, with its markers in a row. */
internal val plainRenderers = FamilyMapRenderers(mapLibre = PlainFamilyMap)

/** A renderer whose map never loads, as a provider that doesn't answer (location-fixes design 4.2). */
internal val failingRenderers = renderersThat { spec, _, onLoadFailed -> LaunchedEffect(spec) { onLoadFailed() } }

/** A renderer that only does [draw] where its map would be, and [onClear] when its tiles are to go. */
internal fun renderersThat(
    onClear: () -> Unit = {},
    draw: @Composable (spec: FamilyMapSpec, focus: MapFocus, onLoadFailed: () -> Unit) -> Unit,
): FamilyMapRenderers =
    FamilyMapRenderers(
        mapLibre =
            object : FamilyMapRenderer {
                override suspend fun clearCache() = onClear()

                @Composable
                override fun Draw(
                    spec: FamilyMapSpec,
                    markers: List<MapMarker>,
                    you: MapYou?,
                    path: MapPath?,
                    focus: MapFocus,
                    onMarkerClick: (markerId: String) -> Unit,
                    places: List<MapPlace>,
                    onCameraMove: ((MapCamera) -> Unit)?,
                    onLongPress: ((LatLng) -> Unit)?,
                    onMapTap: (() -> Unit)?,
                    contentPadding: PaddingValues,
                    onLoadFailed: () -> Unit,
                    modifier: Modifier,
                ) {
                    draw(spec, focus, onLoadFailed)
                }
            },
    )

/** What the shell gives Location's header: Anna, a Parent. */
private val locationViewer = SignedInMember("m1", "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal")

/** The shell's tabs under the family map's dock, More being the one that leads to it. */
private val locationTabs = mainTabs(selected = "More")

/** Draws [content] in the theme of [mode] with the shell's chrome and tabs, as Location's screens are drawn in the shell. */
@Composable
internal fun LocationHost(
    mode: ThemeMode = ThemeMode.Light,
    content: @Composable () -> Unit,
) {
    NhaTheme(mode) {
        CompositionLocalProvider(LocalSignedInMember provides locationViewer, LocalMainTabs provides locationTabs, content = content)
    }
}

/** The Places list's state with the design's places and Anna's alerts, as she may add one. */
internal fun placesState(places: List<Place> = LocationStates.places): PlacesUiState =
    PlacesUiState(
        places =
            LoadState.Content(
                places.map {
                    PlaceRow(
                        place = it,
                        alerts = placeAlertsOf(it.id, LocationStates.annasAlerts, LocationStates.annasSharing.membersWithAccess),
                        hereNow = hereNow(it.id, LocationStates.sharing),
                    )
                },
                LocationStates.LOADED_AT,
            ),
        canEdit = true,
    )

/** Design 4.3: School as Anna sees it, Ola there now, Ewa not sharing with her, with the delete confirm when [askingToDelete]. */
internal fun schoolState(
    askingToDelete: Boolean = false,
    place: Place = LocationStates.school,
): PlaceUiState {
    val onMap = LocationStates.atSchool.associateBy { it.member.id }
    return PlaceUiState(
        place =
            LoadState.Content(
                PlaceDetails(
                    place = place,
                    addedBy = LocationStates.tomek,
                    hereNow = listOfNotNull(onMap["m2"]),
                    mayEdit = true,
                    mayDelete = true,
                ),
                LocationStates.LOADED_AT,
            ),
        alerts =
            LoadState.Content(
                LocationStates.family.drop(1).map { member ->
                    val alert = LocationStates.annasAlerts.find { it.placeId == LocationStates.SCHOOL_ID && it.memberId == member.id }
                    AlertRow(
                        member = member,
                        sharesWithYou = onMap[member.id]?.sharing != SharingState.NotSharing,
                        onArrive = alert?.onArrive == true,
                        onLeave = alert?.onLeave == true,
                    )
                },
                LocationStates.LOADED_AT,
            ),
        askingToDelete = askingToDelete,
    )
}

/** Your location's state of [me] with [settings] loaded, at the design's now. */
internal fun sharingState(
    settings: SharingSettings = LocationStates.annasSharing,
    me: SignedInMember = LocationStates.annaSignedIn,
): LocationSharingUiState =
    LocationSharingUiState(
        sharing =
            LoadState.Content(
                YourSharing(
                    me = me,
                    settings = settings,
                    others = LocationStates.family.filter { it.id != me.id },
                    canEdit = true,
                    now = LocationStates.NOW,
                ),
                LocationStates.LOADED_AT,
            ),
    )

/**
 * The map's state with [members] loaded, the design's places and Anna's alerts, as she may edit; the member's own dot at [phoneFix], this phone's reading, or at their last shared position.
 */
internal fun mapState(
    members: List<MemberOnMap> = LocationStates.sharing,
    phoneFix: LocationFix? = null,
): LocationMapUiState {
    val loaded = mapMembersOf(members, LocationStates.NOW)
    return LocationMapUiState(
        members = LoadState.Content(loaded, LocationStates.LOADED_AT),
        yourDot = yourDotOf(loaded.you, phoneFix),
        places = LocationStates.places,
        alerts = LocationStates.annasAlerts,
        canEdit = true,
    )
}
