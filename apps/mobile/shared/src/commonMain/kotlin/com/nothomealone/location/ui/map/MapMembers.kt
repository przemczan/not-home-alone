package com.nothomealone.location.ui.map

import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.LatLng
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/** The map's list in its two groups (design 1.1 and 2.1). */
data class MapMembers(
    /** Sharing with the caller, a Child's location off included: newest position first. */
    val sharing: List<MemberOnMap>,
    /** Paused or not sharing: listed by name under "Not on the map", with no marker. */
    val notOnMap: List<MemberOnMap>,
) {
    /** Nobody shares with the caller, nor did: the invitation to share instead of the list (design 2.3). */
    val isEmpty: Boolean get() = sharing.isEmpty() && notOnMap.isEmpty()

    /** Those with a marker, as the list's badge counts them. */
    val onMap: List<MemberOnMap> get() = sharing.filter { it.onMap }

    /** The members whose phones the open map asks to send more often: those it draws. */
    val watchedIds: List<String> get() = onMap.map { it.member.id }

    fun find(memberId: String): MemberOnMap? = (sharing + notOnMap).find { it.member.id == memberId }
}

/** Sorts the members on the map into the list's two groups, as the web's location-people.ts does. */
fun mapMembersOf(members: List<MemberOnMap>): MapMembers {
    val (notOnMap, sharing) = members.partition { it.notOnMap }
    return MapMembers(
        sharing = sharing.sortedWith(newestFirst),
        notOnMap = notOnMap.sortedBy { it.member.displayName },
    )
}

/** Newest position first; one without a position yet after those with one, by name. */
private val newestFirst: Comparator<MemberOnMap> =
    compareByDescending<MemberOnMap, Instant?>(nullsFirst()) { it.latest?.recordedAt }
        .thenBy { it.member.displayName }

/**
 * After this long without a new position a member's phone counts as stopped sending: the map fades their
 * marker and says "Last seen …". The same 2 hours count as a Child's location going off
 * (docs/location/spec.md#notifications).
 */
private val STALE_AFTER = 2.hours

/** Whether a position recorded at [recordedAt] is too old to trust at [now]. */
fun isStale(
    recordedAt: Instant,
    now: Instant,
): Boolean = now - recordedAt > STALE_AFTER

/** A member's marker before the theme gives it colours: where, how sure, and whether it is faded. */
data class MemberPin(
    val memberId: String,
    val name: String,
    /** Their colour's name, such as `teal`. */
    val colour: String,
    val position: LatLng,
    val accuracyMeters: Double,
    /** A Child's location off, or a phone that stopped sending: drawn faded (design 2.1). */
    val faded: Boolean,
    val selected: Boolean,
    /** "Locate now" asks their phone: the marker pulses (design 1.3). */
    val locating: Boolean = false,
)

/** The markers of everyone [members] draws on the map at [now], with [selectedId]'s marked and [locatingIds]' pulsing. */
fun memberPins(
    members: MapMembers,
    selectedId: String?,
    now: Instant,
    locatingIds: Set<String> = emptySet(),
): List<MemberPin> =
    members.onMap.mapNotNull { onMap ->
        onMap.latest?.let { latest ->
            MemberPin(
                memberId = onMap.member.id,
                name = onMap.member.displayName,
                colour = onMap.member.colour,
                position = latest.position,
                accuracyMeters = latest.accuracyMeters,
                faded = onMap.sharing == SharingState.LocationOff || isStale(latest.recordedAt, now),
                selected = onMap.member.id == selectedId,
                locating = onMap.member.id in locatingIds,
            )
        }
    }
