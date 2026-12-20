package com.nothomealone.location.ui.map

import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.phone.LocationFix
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/** The map's list in its two groups (design 1.1 and 2.1), and the caller apart from both (design 1.5). */
data class MapMembers(
    /** Sharing with the caller, a Child's location off included: newest position first. */
    val sharing: List<MemberOnMap>,
    /** Paused or not sharing: listed by name under "Not on the map", with no marker. */
    val notOnMap: List<MemberOnMap>,
    /** The caller, with their own state and newest position: their own dot and chip, never a row; null until the server says. */
    val you: MemberOnMap? = null,
) {
    /** Nobody shares with the caller, nor did: the invitation to share instead of the list (design 2.3). */
    val isEmpty: Boolean get() = sharing.isEmpty() && notOnMap.isEmpty()

    /** Those with a marker, as the list's badge counts them. */
    val onMap: List<MemberOnMap> get() = sharing.filter { it.onMap }

    /** The members whose phones the open map asks to send more often: those it draws. */
    val watchedIds: List<String> get() = onMap.map { it.member.id }

    /** [memberId] in either group, or the caller, whose own card opens as another member's does. */
    fun find(memberId: String): MemberOnMap? = (sharing + notOnMap + listOfNotNull(you)).find { it.member.id == memberId }
}

/** Sorts the members on the map into the list's two groups, the caller apart, as the web's location-people.ts does. */
fun mapMembersOf(members: List<MemberOnMap>): MapMembers {
    val (yours, others) = members.partition { it.isYou }
    val (notOnMap, sharing) = others.partition { it.notOnMap }
    return MapMembers(
        sharing = sharing.sortedWith(newestFirst),
        notOnMap = notOnMap.sortedBy { it.member.displayName },
        you = yours.firstOrNull(),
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

/**
 * The member's own dot on the map (design 1.5): a dot of their colour with its accuracy ring, no pin and no initials,
 * grey while their family doesn't see them ([seenByFamily]).
 */
data class YourDot(
    val position: LatLng,
    val accuracyMeters: Double,
    val recordedAt: Instant,
    /** Read on this phone just now, rather than the last position it shared. */
    val fromThisPhone: Boolean,
    /** The member's own sharing, as their family is shown it. */
    val sharing: SharingState,
) {
    /** Whether their family sees them now: sharing, neither paused nor stopped. */
    val seenByFamily: Boolean get() = sharing == SharingState.Sharing
}

/**
 * Where [you] are drawn: at the phone's own [phoneFix] while the open map may read it, else at your last shared
 * position; null before the list knows you or with neither position.
 */
fun yourDotOf(
    you: MemberOnMap?,
    phoneFix: LocationFix?,
): YourDot? {
    if (you == null) return null
    if (phoneFix != null) {
        return YourDot(
            position = LatLng(phoneFix.latitude, phoneFix.longitude),
            accuracyMeters = phoneFix.accuracyM,
            recordedAt = phoneFix.recordedAt,
            fromThisPhone = true,
            sharing = you.sharing,
        )
    }
    val latest = you.latest ?: return null
    return YourDot(latest.position, latest.accuracyMeters, latest.recordedAt, fromThisPhone = false, sharing = you.sharing)
}
