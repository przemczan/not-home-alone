package com.nothomealone.location

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.location.setup.LocationSetupScreen
import com.nothomealone.location.sharing.LocationSharingScreen
import com.nothomealone.location.ui.LocationScreen
import com.nothomealone.location.ui.history.LocationHistoryScreen
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable

/** Location's tabs on its root (design 1): Places joins them with 14.8. */
enum class LocationTab { Map, Sharing }

/**
 * Design 1 and 3: Location's root, opened from More, on its [tab]. The route keeps the tab by its name, as a route's
 * arguments are a navigation type each and the shell's graph knows none for an enum.
 */
@Serializable
data class LocationRoute(
    private val tabName: String = LocationTab.Map.name,
) {
    constructor(tab: LocationTab) : this(tab.name)

    val tab: LocationTab get() = LocationTab.valueOf(tabName)
}

/** Design 1, history: one member's route over a day, pushed from their card. */
@Serializable
data class LocationHistoryRoute(
    val memberId: String,
)

/**
 * Design 3: the member's own sharing pushed with a back arrow, for the `/location/sharing` link, as the ongoing
 * notification's. Location's root is a tab root, never pushed, so the link can't open it on its Sharing tab.
 */
@Serializable
data object LocationSharingRoute

/** Design 6: the steps that let the phone share in the background, pushed when sharing goes on. */
@Serializable
data object LocationSetupRoute

/** Adds Location's screens to the shell's graph, its root among them. */
fun NavGraphBuilder.locationGraph(navigator: ShellNavigator) {
    composable<LocationRoute> { entry -> LocationScreen(initialTab = entry.toRoute<LocationRoute>().tab, navigator = navigator) }
    composable<LocationHistoryRoute> { entry ->
        LocationHistoryScreen(memberId = entry.toRoute<LocationHistoryRoute>().memberId, navigator = navigator)
    }
    composable<LocationSharingRoute> { LocationSharingScreen(navigator = navigator) }
    composable<LocationSetupRoute> { LocationSetupScreen(navigator = navigator) }
}
