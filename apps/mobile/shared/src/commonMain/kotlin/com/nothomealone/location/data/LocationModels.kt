package com.nothomealone.location.data

import com.nothomealone.location.map.LatLng
import com.nothomealone.members.Member
import kotlin.time.Instant

/** What the caller is shown of a member who may share with them (docs/location/spec.md#features). */
enum class SharingState {
    Sharing,

    /** Paused for a while, until [MemberOnMap.pausedUntil] when it has an end. */
    Paused,

    /** Stopped sharing with the caller. */
    NotSharing,

    /** A Child without control whose phone stopped sending: location off, permission revoked or 2 hours silent. */
    LocationOff,
}

/** Where a position is, in words: a family place, or the road and area near it (docs/location/maps.md#place-names). */
sealed interface PlaceName {
    /** "At School": the position is inside one of the family's places, [placeId]. */
    data class AtPlace(
        val name: String,
        val placeId: String,
    ) : PlaceName

    /** "near Marszałkowska, Śródmieście": the nearest named road and the area it lies in, either of them unknown. */
    data class Near(
        val road: String?,
        val area: String?,
    ) : PlaceName
}

/** A member's newest position, as the map and their screen show it. */
data class LatestPosition(
    val position: LatLng,
    /** How far the real spot may be from the marker. */
    val accuracyMeters: Double,
    /** When the phone took the fix, not when the server got it. */
    val recordedAt: Instant,
    /** The phone's battery level then; null when the phone didn't say. */
    val batteryPercent: Int?,
    /** Whether the phone was moving then; null when the phone didn't say, as an older app doesn't. */
    val moving: Boolean?,
    /** Null where nothing near has a name. */
    val placeName: PlaceName?,
    /** Whether the phone said it sends nothing more until it moves, as a resting iPhone does. */
    val silentAtRest: Boolean = false,
)

/**
 * A member the caller may see on the family map, with how the family list names and draws them; the caller too
 * ([isYou]), with their own state and newest position (design 1.5).
 */
data class MemberOnMap(
    val member: Member,
    val sharing: SharingState,
    /** The end of a pause; null for a pause with no end, and for every other state. */
    val pausedUntil: Instant?,
    /** Null before their phone first sent a position. */
    val latest: LatestPosition?,
    /** The caller themselves: drawn as their own dot, never in the lists of the others. */
    val isYou: Boolean = false,
) {
    /**
     * Whether the member has a marker: a newest position, while they share or with their location off, as the
     * last place they were seen stays on the map (design 2.1).
     */
    val onMap: Boolean
        get() = latest != null && (sharing == SharingState.Sharing || sharing == SharingState.LocationOff)

    /** Paused or not sharing: listed under "Not on the map", with no marker (assumption 12). */
    val notOnMap: Boolean
        get() = sharing == SharingState.Paused || sharing == SharingState.NotSharing
}

/** One position of a member's history, oldest first in a day. */
data class PathPoint(
    val position: LatLng,
    val accuracyMeters: Double,
    val recordedAt: Instant,
)

/** The map's colours, light or dark as the app is drawn: the server styles the map for each. */
enum class MapFlavor { Light, Dark }

/** How the family's map is asked for: in the app's colours, labelled in the app's [language], two letters. */
data class MapLook(
    val flavor: MapFlavor,
    val language: String,
)
