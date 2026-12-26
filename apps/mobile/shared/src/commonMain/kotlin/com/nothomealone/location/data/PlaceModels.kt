package com.nothomealone.location.data

import com.nothomealone.location.map.LatLng

/** One of the family's places (docs/location/places.md): a name, a pin and a radius around it, everyone's to see. */
data class Place(
    val id: String,
    val name: String,
    val centre: LatLng,
    val radiusMeters: Int,
    /** The member who added it; a removed member's id stays. */
    val createdBy: String,
    /** What the map and the lists draw it with. */
    val icon: PlaceIcon = PlaceIcon.Pin,
    /** Whether a Parent marked it as the family's Home, at most one place; null from an older server, which knows no Home. */
    val isHome: Boolean? = null,
)

/** A place's icon, one of eight (docs/location/design/redesign.html B.6); the pin when none was picked. */
enum class PlaceIcon {
    Pin,
    Home,
    FamilyHome,
    School,
    Work,
    Sport,
    Swimming,
    Shopping,
}

/** One of the caller's own alerts: told when [memberId] arrives at or leaves [placeId]. */
data class PlaceAlert(
    val placeId: String,
    val memberId: String,
    val onArrive: Boolean,
    val onLeave: Boolean,
)

/** A place as the form sends it, new or changed whole. */
data class PlaceDraft(
    val name: String,
    val centre: LatLng,
    val radiusMeters: Int,
    val icon: PlaceIcon = PlaceIcon.Pin,
)

/** Where an address search ran (docs/location/design/redesign.html, "How address search works"). */
enum class AddressSearchSource {
    /** The family's own map file, on the server: what is typed stays there. */
    MapFile,
    MapTiler,
    Stadia,
}

/** What an address search result is, which picks its icon and its line. */
enum class AddressKind {
    Address,
    Street,
    Area,
    School,
    NurserySchool,
    Sport,
    SwimmingPool,
    Shop,
    Place,
    ;

    /** The kind's key, as the server names it: `swimming-pool`. */
    val key: String
        get() = name.replace(KEY_WORD_START, "-$1").lowercase().removePrefix("-")

    companion object {
        private val KEY_WORD_START = Regex("([A-Z])")

        /** The kind of [key], as the server names it; null for none or one this app doesn't know. */
        fun ofKey(key: String): AddressKind? = entries.firstOrNull { it.key == key }
    }
}

/** Whether a result of this kind is a named place, whose name a new place starts with, rather than an address or an area. */
val AddressKind.isNamedPlace: Boolean
    get() = this != AddressKind.Address && this != AddressKind.Street && this != AddressKind.Area

/** One address search result: what it's called, the area it's in when known, and where it is. */
data class AddressResult(
    val name: String,
    val area: String?,
    val kind: AddressKind,
    val position: LatLng,
)

/** What an address search answered. */
sealed interface AddressSearchOutcome {
    /** The search ran on [source], best match first; [source] is null when there's nowhere to search. */
    data class Found(
        val source: AddressSearchSource?,
        val results: List<AddressResult>,
    ) : AddressSearchOutcome

    /** The search couldn't run: offline, or the server failed. */
    data class Failed(
        val cause: Throwable,
    ) : AddressSearchOutcome
}

/** The bounds the server holds a place to (packages/contracts/src/location/places.ts). */
object PlaceLimits {
    const val NAME_MAX_LENGTH = 80
    const val RADIUS_MIN = 50
    const val RADIUS_MAX = 1000
    const val RADIUS_DEFAULT = 150

    /** The fewest letters the server searches addresses with. */
    const val SEARCH_MIN_LENGTH = 3

    /** The most characters the server searches addresses with (packages/contracts/src/location/search.ts). */
    const val SEARCH_MAX_LENGTH = 100
}
