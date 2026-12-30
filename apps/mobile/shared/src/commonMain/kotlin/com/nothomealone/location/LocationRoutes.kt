package com.nothomealone.location

import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.composable
import androidx.navigation.toRoute
import com.nothomealone.location.data.AddressKind
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.places.NewPlaceFrom
import com.nothomealone.location.places.PlaceFormScreen
import com.nothomealone.location.places.PlaceScreen
import com.nothomealone.location.places.PlacesScreen
import com.nothomealone.location.reminders.RemindersScreen
import com.nothomealone.location.setup.LocationSetupScreen
import com.nothomealone.location.setup.SetupPurpose
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.ui.history.LocationHistoryScreen
import com.nothomealone.location.ui.map.LocationMapScreen
import com.nothomealone.location.ui.map.LocationMemberScreen
import com.nothomealone.shell.ShellNavigator
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Location's root, opened from More: the family map. */
@Serializable
data object LocationRoute

/** One person on the map: where they are, Locate now and their history. */
@Serializable
data class LocationMemberRoute(
    val memberId: String,
)

/** The family's places, with the search that adds one. */
@Serializable
data object LocationPlacesRoute

/** One member's route over a day, pushed from their screen or from Your location. */
@Serializable
data class LocationHistoryRoute(
    val memberId: String,
)

/** The `/location/sharing` link, as the ongoing notification's: the map with Your location open over it (B.3). */
@Serializable
data object LocationSharingRoute

/** One place with the member's alerts for it, also from an alert's link; [added] says that it was just added, [notTicked] that it couldn't be ticked for connections then. */
@Serializable
data class LocationPlaceRoute(
    val placeId: String,
    val added: Boolean = false,
    val notTicked: Boolean = false,
)

/**
 * A new place, by its spot, name, icon and radius. It starts at [latitude] and [longitude], such as a search result's or
 * a long-press's spot; with none, by picking one on the map. From a search result it shows the result's [address] and
 * [area]; its [kind] (an address search result's, as the server names it) picks the icon, and [name] fills the name in
 * for a named place.
 */
@Serializable
data class LocationNewPlaceRoute(
    val latitude: Double? = null,
    val longitude: Double? = null,
    val name: String = "",
    val address: String = "",
    val area: String = "",
    val kind: String = "",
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
            )
}

/** Changing a place, pushed from its screen; [startsTicked], from choosing a place for connections, turns their switch on. */
@Serializable
data class LocationEditPlaceRoute(
    val placeId: String,
    val startsTicked: Boolean = false,
)

/** The member's own reminders at a place. */
@Serializable
data object LocationRemindersRoute

/** The same with one of them open, as its notification's link opens it. */
@Serializable
data class LocationReminderRoute(
    val reminderId: String,
)

/**
 * The permission set-up: the steps that let the phone send its location in the background, pushed when sharing goes on,
 * or for the member's [ownReminders] or [connections] once those may use it. With [offer] it asks first whether they may.
 * With [everyUse], from a server with the one location switch, it is for all that the switch turns on.
 */
@Serializable
data class LocationSetupRoute(
    val ownReminders: Boolean = false,
    val offer: Boolean = false,
    val connections: Boolean = false,
    val everyUse: Boolean = false,
) {
    val purpose: SetupPurpose
        get() =
            when {
                everyUse -> SetupPurpose.EveryUse
                connections -> if (offer) SetupPurpose.ConnectionsOffer else SetupPurpose.Connections
                offer -> SetupPurpose.OwnRemindersOffer
                ownReminders -> SetupPurpose.OwnReminders
                else -> SetupPurpose.Sharing
            }
}

/**
 * Turning location on: the permission set-up with the question who will see the member in its first step. [asked] is what
 * it is turned on for, as text, since a route holds no nested types.
 */
@Serializable
data class LocationTurnOnRoute(
    private val asked: String,
) {
    constructor(turnOnFor: TurnOnFor) : this(Json.encodeToString(turnOnFor))

    val turnOnFor: TurnOnFor get() = Json.decodeFromString(asked)
}

/**
 * Adds Location's screens to the shell's graph, its root among them. The link to Your location pushes the map again
 * with Your location open, as the root itself is never pushed.
 */
fun NavGraphBuilder.locationGraph(navigator: ShellNavigator) {
    composable<LocationRoute> { LocationMapScreen(navigator = navigator) }
    composable<LocationMemberRoute> { entry ->
        LocationMemberScreen(memberId = entry.toRoute<LocationMemberRoute>().memberId, navigator = navigator)
    }
    composable<LocationPlacesRoute> { PlacesScreen(navigator = navigator) }
    composable<LocationRemindersRoute> { RemindersScreen(navigator = navigator) }
    composable<LocationReminderRoute> { entry ->
        RemindersScreen(navigator = navigator, openedReminderId = entry.toRoute<LocationReminderRoute>().reminderId)
    }
    composable<LocationHistoryRoute> { entry ->
        LocationHistoryScreen(memberId = entry.toRoute<LocationHistoryRoute>().memberId, navigator = navigator)
    }
    composable<LocationSharingRoute> { LocationMapScreen(navigator = navigator, yourLocationOpen = true) }
    composable<LocationSetupRoute> { entry ->
        LocationSetupScreen(navigator = navigator, purpose = entry.toRoute<LocationSetupRoute>().purpose)
    }
    composable<LocationTurnOnRoute> { entry ->
        LocationSetupScreen(
            navigator = navigator,
            purpose = SetupPurpose.TurnOn,
            turnOnFor = entry.toRoute<LocationTurnOnRoute>().turnOnFor,
        )
    }
    composable<LocationPlaceRoute> { entry ->
        val route = entry.toRoute<LocationPlaceRoute>()
        PlaceScreen(placeId = route.placeId, added = route.added, notTicked = route.notTicked, navigator = navigator)
    }
    composable<LocationNewPlaceRoute> { entry ->
        PlaceFormScreen(placeId = null, navigator = navigator, from = entry.toRoute<LocationNewPlaceRoute>().from)
    }
    composable<LocationEditPlaceRoute> { entry ->
        val route = entry.toRoute<LocationEditPlaceRoute>()
        PlaceFormScreen(placeId = route.placeId, navigator = navigator, startsTicked = route.startsTicked)
    }
}
