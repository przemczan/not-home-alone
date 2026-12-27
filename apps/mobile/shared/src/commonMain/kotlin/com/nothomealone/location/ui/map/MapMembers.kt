package com.nothomealone.location.ui.map

import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.phone.LocationFix
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/** The map's list in its two groups (design 1.1 and 2.1), and the caller apart from both (design 1.5). */
data class MapMembers(
    /** Sharing with the caller, a Child's location off included: low on battery first, then moving, then newest position. */
    val sharing: List<MemberOnMap>,
    /** Paused or not sharing: listed by name under "Not on the map", with no marker. */
    val notOnMap: List<MemberOnMap>,
    /** Those the "Moving" chip narrows the list to, as they were when it was sorted. */
    val moving: List<MemberOnMap> = emptyList(),
    /** The caller, with their own state and newest position: their own dot, never a row nor a chip; null until the server says. */
    val you: MemberOnMap? = null,
) {
    /** Nobody shares with the caller, nor did: the invitation to share instead of the list (design 2.3). */
    val isEmpty: Boolean get() = sharing.isEmpty() && notOnMap.isEmpty()

    /** Those with a marker, as the list's badge counts them. */
    val onMap: List<MemberOnMap> get() = sharing.filter { it.onMap }

    /** Those the "Low battery" chip narrows the list to. */
    val lowOnBattery: List<MemberOnMap> get() = sharing.filter { it.lowOnBattery }

    /** The members whose phones the open map asks to send more often: those it draws. */
    val watchedIds: List<String> get() = onMap.map { it.member.id }

    /** [memberId] in either group, whose screen opens; never the caller, whose own dot opens Your location instead. */
    fun find(memberId: String): MemberOnMap? = (sharing + notOnMap).find { it.member.id == memberId }
}

/**
 * Sorts the members on the map into the list's two groups, the caller apart, as they are at [now]. Unlike on the
 * web, low batteries come first, then who is moving.
 */
fun mapMembersOf(
    members: List<MemberOnMap>,
    now: Instant,
): MapMembers {
    val (yours, others) = members.partition { it.isYou }
    val (notOnMap, sharing) = others.partition { it.notOnMap }
    val sorted = sharing.sortedWith(lowBatteryThenMovingThenNewest(now))
    return MapMembers(
        sharing = sorted,
        notOnMap = notOnMap.sortedBy { it.member.displayName },
        moving = sorted.filter { it.isMoving(now) },
        you = yours.firstOrNull(),
    )
}

/** Under this a phone's battery counts as low: its member comes first, in the warning colour. */
private const val LOW_BATTERY_PERCENT = 15

/** Whether a phone at [percent] is low on battery. */
fun isLowBattery(percent: Int): Boolean = percent < LOW_BATTERY_PERCENT

/** Whether the member's phone is on the map and low on battery, as its newest position said. */
val MemberOnMap.lowOnBattery: Boolean
    get() = onMap && latest?.batteryPercent?.let(::isLowBattery) == true

/**
 * Whether the member's phone says it was moving at its newest position, while that is fresh enough to show at [now];
 * never guessed for a phone that doesn't say.
 */
fun MemberOnMap.isMoving(now: Instant): Boolean =
    sharing == SharingState.Sharing && latest?.let { it.moving == true && !isStale(it, now) } == true

/** Low on battery first, then moving, then newest position; one without a position yet after those with one, by name. */
private fun lowBatteryThenMovingThenNewest(now: Instant): Comparator<MemberOnMap> =
    compareByDescending<MemberOnMap> { it.lowOnBattery }
        .thenByDescending { it.isMoving(now) }
        .thenByDescending(nullsFirst<Instant>()) { it.latest?.recordedAt }
        .thenBy { it.member.displayName }

/**
 * After this long without a new position a member's phone counts as stopped sending: the map fades their
 * marker and says "Last seen …". A Child's location counts as off after as long
 * (docs/location/spec.md#notifications).
 */
private val STALE_AFTER = 2.hours

/** The same for a phone that said it stays silent until it moves, as a resting iPhone does. */
private val SILENT_AT_REST_STALE_AFTER = 24.hours

/** Whether a member's newest position is too old to trust at [now]. */
fun isStale(
    latest: LatestPosition,
    now: Instant,
): Boolean = isStale(latest.recordedAt, latest.silentAtRest, now)

/** Whether a position recorded at [recordedAt] is, for a phone that is [silentAtRest] after it or not. */
fun isStale(
    recordedAt: Instant,
    silentAtRest: Boolean,
    now: Instant,
): Boolean = now - recordedAt > if (silentAtRest) SILENT_AT_REST_STALE_AFTER else STALE_AFTER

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
    /** The family's place they are at now; null elsewhere. */
    val placeId: String? = null,
)

/** One marker of the map: one person, or everyone who is at the same family place, newest position first. */
data class MarkerGroup(
    val pins: List<MemberPin>,
) {
    val shared: Boolean get() = pins.size > 1

    /** What a tap on the marker names: the person, or for a shared one the place. */
    val id: String get() = if (shared) sharedMarkerId(pins.first().placeId.orEmpty()) else pins.first().memberId
}

/** The id of the marker shared by those at [placeId], which is no member's. */
fun sharedMarkerId(placeId: String): String = "place-$placeId"

/**
 * [pins] with those at the same family place on one marker (ui-guidelines.md, section 6). The person whose card is
 * open, and one whose position is too old to say they are still there, keep a marker of their own.
 */
fun markerGroups(pins: List<MemberPin>): List<MarkerGroup> =
    pins
        .groupBy { pin -> pin.placeId?.takeUnless { pin.selected || pin.faded }?.let(::sharedMarkerId) ?: pin.memberId }
        .values
        .map(::MarkerGroup)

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
                faded = onMap.sharing == SharingState.LocationOff || isStale(latest, now),
                selected = onMap.member.id == selectedId,
                locating = onMap.member.id in locatingIds,
                placeId = (latest.placeName as? PlaceName.AtPlace)?.placeId,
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
