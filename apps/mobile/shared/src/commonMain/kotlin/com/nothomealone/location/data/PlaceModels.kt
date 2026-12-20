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
)

/** One of the caller's own alerts: told when [memberId] arrives at or leaves [placeId]. */
data class PlaceAlert(
    val placeId: String,
    val memberId: String,
    val onArrive: Boolean,
    val onLeave: Boolean,
) {
    /** How many of its two switches are on. */
    val switchesOn: Int get() = (if (onArrive) 1 else 0) + (if (onLeave) 1 else 0)
}

/** A place as the form sends it, new or changed whole. */
data class PlaceDraft(
    val name: String,
    val centre: LatLng,
    val radiusMeters: Int,
)

/** The bounds the server holds a place to (packages/contracts/src/location/places.ts). */
object PlaceLimits {
    const val NAME_MAX_LENGTH = 80
    const val RADIUS_MIN = 50
    const val RADIUS_MAX = 1000
    const val RADIUS_DEFAULT = 150
}
