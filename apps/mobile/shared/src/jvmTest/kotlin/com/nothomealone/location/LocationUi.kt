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
import com.nothomealone.location.places.alertsOn
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.ui.LocationRoot
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.mapMembersOf
import com.nothomealone.location.ui.map.yourDotOf
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellChrome
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode

/** The map as the tests draw it, without a map engine: the plain renderer, with its markers in a row. */
internal val plainRenderers = FamilyMapRenderers(mapLibre = PlainFamilyMap)

/** A renderer whose map never loads, as a provider that doesn't answer (location-fixes design 4.2). */
internal val failingRenderers =
    FamilyMapRenderers(
        mapLibre =
            object : FamilyMapRenderer {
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
                    contentPadding: PaddingValues,
                    onLoadFailed: () -> Unit,
                    modifier: Modifier,
                ) {
                    LaunchedEffect(spec) { onLoadFailed() }
                }
            },
    )

/** What the shell gives Location's top bar: Anna, a Parent. */
private val locationChrome =
    ShellChrome(
        member = SignedInMember("m1", "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal"),
        avatarPhotoUrl = null,
        unreadNotifications = 0,
        onOpenNotifications = {},
        onOpenAccount = {},
    )

/** Draws [content] in the theme of [mode] with the shell's chrome, as Location's screens are drawn in the shell. */
@Composable
internal fun LocationHost(
    mode: ThemeMode = ThemeMode.Light,
    content: @Composable () -> Unit,
) {
    NhaTheme(mode) {
        CompositionLocalProvider(LocalShellChrome provides locationChrome, content = content)
    }
}

/** Location's root on its Map tab, with [content] under the tabs. */
@Composable
internal fun OnMapTab(content: @Composable () -> Unit) {
    LocationRoot(tab = LocationTab.Map, onTabChosen = {}) { content() }
}

/** Location's root on its Sharing tab, with [content] under the tabs. */
@Composable
internal fun OnSharingTab(content: @Composable () -> Unit) {
    LocationRoot(tab = LocationTab.Sharing, onTabChosen = {}) { content() }
}

/** Location's root on its Places tab, with [content] under the tabs. */
@Composable
internal fun OnPlacesTab(content: @Composable () -> Unit) {
    LocationRoot(tab = LocationTab.Places, onTabChosen = {}) { content() }
}

/** The Places tab's state with the design's places and Anna's alerts, as she may add one. */
internal fun placesState(places: List<Place> = LocationStates.places): PlacesUiState =
    PlacesUiState(
        places =
            LoadState.Content(
                places.map { PlaceRow(it, alertsOn(it.id, LocationStates.annasAlerts, LocationStates.annasSharing.membersWithAccess)) },
                LocationStates.LOADED_AT,
            ),
        canEdit = true,
    )

/** Design 4.3: School as Anna sees it, Ola there now, Ewa not sharing with her, with the delete confirm when [askingToDelete]. */
internal fun schoolState(askingToDelete: Boolean = false): PlaceUiState {
    val onMap = LocationStates.atSchool.associateBy { it.member.id }
    return PlaceUiState(
        place =
            LoadState.Content(
                PlaceDetails(
                    place = LocationStates.school,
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

/** The Sharing tab's state of [me] with [settings] loaded, at the design's now. */
internal fun sharingState(
    settings: SharingSettings = LocationStates.annasSharing,
    me: SignedInMember = LocationStates.annaSignedIn,
    askingToDeleteHistory: Boolean = false,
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
        askingToDeleteHistory = askingToDeleteHistory,
    )

/**
 * The Map tab's state with [members] loaded, history kept 7 days, and [selected]'s card open; the member's own dot at
 * [phoneFix], this phone's reading, or at their last shared position.
 */
internal fun mapState(
    members: List<MemberOnMap> = LocationStates.sharing,
    selected: String? = null,
    phoneFix: LocationFix? = null,
): LocationMapUiState {
    val loaded = mapMembersOf(members)
    return LocationMapUiState(
        members = LoadState.Content(loaded, LocationStates.LOADED_AT),
        historyDays = 7,
        selectedMemberId = selected,
        yourDot = yourDotOf(loaded.you, phoneFix),
    )
}
