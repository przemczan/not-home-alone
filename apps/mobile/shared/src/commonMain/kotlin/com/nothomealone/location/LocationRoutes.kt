package com.nothomealone.location

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.places.AddPlaceScreen
import com.nothomealone.location.places.NewPlaceFrom
import com.nothomealone.location.places.PlaceFormScreen
import com.nothomealone.location.setup.LocationSetupScreen
import com.nothomealone.location.ui.LocationScreen
import com.nothomealone.location.ui.history.LocationHistoryScreen
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.UnmovedMainScreen
import kotlinx.serialization.Serializable

/**
 * Docs/location/design/redesign.html B.1: Location's root, opened from More, the family map. With [placeId], the map
 * opens with that place's card (B.4); [placeAdded] says the place was just added, so the map says so ("Grandma's
 * added. The whole family sees it."). With [yourLocationOpen], Your location is open over it (B.3).
 */
@Serializable
data class LocationRoute(
    val placeId: String? = null,
    val placeAdded: Boolean = false,
    val yourLocationOpen: Boolean = false,
)

/** Design 1, history: one member's route over a day, pushed from their card. */
@Serializable
data class LocationHistoryRoute(
    val memberId: String,
)

/** The `/location/sharing` link, as the ongoing notification's: the map with Your location open over it (B.3). */
@Serializable
data object LocationSharingRoute

/** A link to `/location/places/<id>`, as an arrive or leave alert's: the map with the place's card (B.4). */
@Serializable
data class LocationPlaceRoute(
    val placeId: String,
)

/**
 * B.5 of docs/location/design/redesign.html: "Add a place", the search for an address or place that adding one starts
 * with, from Add place; [query] is the words already in the field, as B.6's Change comes back with them.
 */
@Serializable
data class LocationAddPlaceRoute(
    val query: String = "",
)

/**
 * B.6 of docs/location/design/redesign.html: a new place, by pin, name, icon and radius. It starts at [latitude] and
 * [longitude], such as a search result's or a long-press's spot; with none, at someone on the map, as before. From a
 * search result it shows the result's [address] and [area] with Change, which goes back to the search with [query]; its
 * [kind] (an address search result's, as the server names it) picks the icon, and [name] fills the name in for a named
 * place.
 */
@Serializable
data class LocationNewPlaceRoute(
    val latitude: Double? = null,
    val longitude: Double? = null,
    val name: String = "",
    val address: String = "",
    val area: String = "",
    val kind: String = "",
    val query: String = "",
) {
    /** Where the form starts, as its view model takes it. */
    val from: NewPlaceFrom
        get() =
            NewPlaceFrom(
                point = if (latitude != null && longitude != null) LatLng(latitude, longitude) else null,
                name = name,
                address = address,
                area = area,
                kind = AddressKind.ofKey(kind),
                query = query,
            )
}

/** Design 4.4: changing a place, pushed from its card. */
@Serializable
data class LocationEditPlaceRoute(
    val placeId: String,
)

/** Design 6: the steps that let the phone share in the background, pushed when sharing goes on. */
@Serializable
data object LocationSetupRoute

/**
 * Adds Location's screens to the shell's graph, its root among them. The links to a place and to Your location push
 * the root again, with the place's card or Your location open, as the root itself is never pushed.
 */
fun NavGraphBuilder.locationGraph(navigator: ShellNavigator) {
    composable<LocationRoute> { entry ->
        UnmovedMainScreen { LocationScreen(route = entry.toRoute<LocationRoute>(), navigator = navigator) }
    }
    composable<LocationHistoryRoute> { entry ->
        LocationHistoryScreen(memberId = entry.toRoute<LocationHistoryRoute>().memberId, navigator = navigator)
    }
    composable<LocationSharingRoute> { LocationScreen(route = LocationRoute(yourLocationOpen = true), navigator = navigator) }
    composable<LocationSetupRoute> { LocationSetupScreen(navigator = navigator) }
    composable<LocationPlaceRoute> { entry ->
        LocationScreen(route = LocationRoute(placeId = entry.toRoute<LocationPlaceRoute>().placeId), navigator = navigator)
    }
    composable<LocationAddPlaceRoute> { entry ->
        AddPlaceScreen(query = entry.toRoute<LocationAddPlaceRoute>().query, navigator = navigator)
    }
    composable<LocationNewPlaceRoute> { entry ->
        PlaceFormScreen(placeId = null, navigator = navigator, from = entry.toRoute<LocationNewPlaceRoute>().from)
    }
    composable<LocationEditPlaceRoute> { entry ->
        PlaceFormScreen(placeId = entry.toRoute<LocationEditPlaceRoute>().placeId, navigator = navigator)
    }
}
