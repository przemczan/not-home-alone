package com.nothomealone.location

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.PlainFamilyMap
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.location.ui.LocationRoot
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.mapMembersOf
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellChrome
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode

/** The map as the tests draw it, without a map engine: the plain renderer, with its markers in a row. */
internal val plainRenderers = FamilyMapRenderers(mapLibre = PlainFamilyMap)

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

/** The Map tab's state with [members] loaded, history kept 7 days, and [selected]'s card open. */
internal fun mapState(
    members: List<MemberOnMap> = LocationStates.sharing,
    selected: String? = null,
): LocationMapUiState =
    LocationMapUiState(
        members = LoadState.Content(mapMembersOf(members), LocationStates.LOADED_AT),
        historyDays = 7,
        selectedMemberId = selected,
    )
