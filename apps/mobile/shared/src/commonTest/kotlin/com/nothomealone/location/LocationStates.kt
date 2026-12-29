package com.nothomealone.location

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.location.data.ConnectionsChoice
import com.nothomealone.location.data.LatestPosition
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.Place
import com.nothomealone.location.data.PlaceAlert
import com.nothomealone.location.data.PlaceIcon
import com.nothomealone.location.data.PlaceName
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.data.TemporaryShare
import com.nothomealone.location.data.TickedPlace
import com.nothomealone.location.data.ToldOfPlace
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapSource
import com.nothomealone.location.map.MapStyle
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import kotlinx.datetime.LocalDate
import kotlin.time.Duration
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/** The family map the tests show, as on design 1.1 and 2.1, seen by Anna (`m1`), a Parent, at [NOW]. */
object LocationStates {
    /** Saturday 19 December 2026, 14:35 UTC, as the design's frames. */
    val NOW: Instant = Instant.parse("2026-12-19T14:35:00Z")
    val LOADED_AT: Instant = Instant.parse("2026-12-19T14:34:00Z")
    val TODAY: LocalDate = LocalDate(2026, 12, 19)

    val anna = member("m1", "Anna", "teal")
    val ola = member("m2", "Ola", "pink", MemberRole.Child)
    val tomek = member("m3", "Tomek", "blue")
    val jan = member("m4", "Jan", "green", MemberRole.Child)
    val ewa = member("m5", "Ewa", "violet")

    val family = listOf(anna, ola, tomek, jan, ewa)

    /** Design 1.5: Anna herself, sharing, her last shared position a minute old near Chmielna. */
    val you =
        onMap(anna, ago = 1.minutes, place = PlaceName.Near("Chmielna", null), battery = 80, at = LatLng(52.2305, 21.0105), isYou = true)

    /**
     * Design 1.1: Ola at School, Tomek near Chmielna, Jan near Wilanowska with a low battery, and Anna herself, as the
     * server lists her too.
     */
    val sharing =
        listOf(
            onMap(ola, ago = 3.minutes, place = PlaceName.AtPlace("School", SCHOOL_ID), battery = 64, at = LatLng(52.2297, 21.0122)),
            onMap(tomek, ago = 5.minutes, place = PlaceName.Near("Chmielna", null), battery = 91, at = LatLng(52.2310, 21.0100)),
            onMap(jan, ago = 12.minutes, place = PlaceName.Near("Wilanowska", "Mokotów"), battery = 14, at = LatLng(52.1900, 21.0200)),
            you,
        )

    /** Design 2.1: Ola's location off, Tomek silent for 3 hours, Jan paused until 18:00 and Ewa not sharing. */
    val everyState =
        listOf(
            onMap(ola, ago = 33.minutes, place = PlaceName.AtPlace("School", SCHOOL_ID), battery = 40, sharing = SharingState.LocationOff),
            onMap(tomek, ago = 3.hours, place = PlaceName.Near("Chmielna", null), battery = 9),
            MemberOnMap(jan, SharingState.Paused, pausedUntil = Instant.parse("2026-12-19T18:00:00Z"), latest = null),
            MemberOnMap(ewa, SharingState.NotSharing, pausedUntil = null, latest = null),
        )

    const val SCHOOL_ID = "p-school"
    const val HOME_ID = "p-home"
    const val POOL_ID = "p-pool"

    /** Design 4.1: School, added by Tomek; Home, by Anna; the swimming pool, by Ewa. */
    val school = Place(SCHOOL_ID, "School", LatLng(52.2297, 21.0122), radiusMeters = 150, createdBy = "m3", icon = PlaceIcon.School)
    val home = Place(HOME_ID, "Home", LatLng(52.2200, 21.0000), radiusMeters = 100, createdBy = "m1", icon = PlaceIcon.Home)
    val pool = Place(POOL_ID, "Swimming pool", LatLng(52.2400, 21.0300), radiusMeters = 200, createdBy = "m5", icon = PlaceIcon.Swimming)
    val places = listOf(school, home, pool)

    /** The same places on a server that knows ticks for connections, those of [placeIds] ticked. */
    fun placesTicked(vararg placeIds: String): List<Place> = places.map { it.copy(connectionsMayKnow = it.id in placeIds) }

    /** Design 4.3: Anna's alerts, 4 on for School (Ola both, Jan and Ewa arriving) and 2 for Home; none for the pool. */
    val annasAlerts =
        listOf(
            PlaceAlert(SCHOOL_ID, "m2", onArrive = true, onLeave = true),
            PlaceAlert(SCHOOL_ID, "m4", onArrive = true, onLeave = false),
            PlaceAlert(SCHOOL_ID, "m5", onArrive = true, onLeave = false),
            PlaceAlert(HOME_ID, "m2", onArrive = true, onLeave = false),
            PlaceAlert(HOME_ID, "m4", onArrive = true, onLeave = false),
        )

    /** Design 4.3: Ola at School, Tomek and Jan sharing elsewhere, Ewa not sharing with Anna now, Anna herself at School too. */
    val atSchool =
        listOf(
            you.copy(latest = you.latest?.copy(placeName = PlaceName.AtPlace("School", SCHOOL_ID))),
            onMap(ola, ago = 3.minutes, place = PlaceName.AtPlace("School", SCHOOL_ID), battery = 64, at = LatLng(52.2297, 21.0122)),
            onMap(tomek, ago = 5.minutes, place = PlaceName.Near("Chmielna", null), battery = 91, at = LatLng(52.2310, 21.0100)),
            onMap(jan, ago = 12.minutes, place = PlaceName.Near("Wilanowska", "Mokotów"), battery = 14, at = LatLng(52.1900, 21.0200)),
            MemberOnMap(ewa, SharingState.NotSharing, pausedUntil = null, latest = null),
        )

    /** Anna signed in, a Parent; Ola, a Child; as the Sharing tab knows them. */
    val annaSignedIn = SignedInMember("m1", "Anna", isAdmin = false, role = MemberRole.Parent, colour = "teal")
    val olaSignedIn = SignedInMember("m2", "Ola", isAdmin = false, role = MemberRole.Child, colour = "pink")

    /** Design 3.1: Anna shares with Tomek and Ewa, with Jan for a while until 18:00, her check-ins going to Tomek and Jan. */
    val annasSharing =
        SharingSettings(
            shareWith = listOf("m3", "m5"),
            pausedUntil = null,
            stopped = false,
            temporaryShares =
                listOf(
                    TemporaryShare(
                        id = "s-jan",
                        memberIds = listOf("m4"),
                        from = Instant.parse("2026-12-19T13:00:00Z"),
                        until = Instant.parse("2026-12-19T18:00:00Z"),
                    ),
                ),
            checkInRecipients = listOf("m3", "m4"),
            historyDays = 7,
            decidesOwnLocation = null,
            membersWithAccess = setOf("m2", "m3", "m4", "m5"),
        )

    /** Design 3.3: Anna's sharing paused until 18:00. */
    val annasPause = annasSharing.copy(pausedUntil = Instant.parse("2026-12-19T18:00:00Z"), temporaryShares = emptyList())

    /** Design 3.7: Ola, a Child without control, shares with every Parent and chose no other Child; check-ins to Anna and Tomek. */
    val olasSharing =
        SharingSettings(
            shareWith = emptyList(),
            pausedUntil = null,
            stopped = false,
            temporaryShares = emptyList(),
            checkInRecipients = listOf("m1", "m3"),
            historyDays = 7,
            decidesOwnLocation = false,
            membersWithAccess = setOf("m1", "m3", "m4", "m5"),
        )

    /** Anna before she chose anyone: sharing with nobody. */
    val nobodyChosen = annasSharing.copy(shareWith = emptyList(), temporaryShares = emptyList())

    /** Anna lets connections know which places she's at, also while she doesn't share, and is at Home now. */
    val annaKnown =
        ConnectionsChoice(
            mayKnow = true,
            withoutSharing = true,
            parentDecides = false,
            connections = listOf("Home Assistant", "Hall lights"),
            places = listOf(TickedPlace("Home", ToldOfPlace.At), TickedPlace("School", ToldOfPlace.NotAt)),
            unknownBecause = null,
        )

    /** A map that is ready, from the family's map file. */
    val readyMap =
        FamilyMapSpec(
            source = MapSource.MapFile,
            style = MapStyle.Url("https://family.example/api/v1/location/map/style.json"),
            attribution = "© OpenStreetMap",
            googleMapsInPlayApp = false,
            serverOrigin = "https://family.example",
            bearerToken = "token",
        )

    /** Design 2.5: no map file yet. */
    val mapNotSetUp = readyMap.copy(style = null)

    /** Ola's day, as design 1.4: her first position at 07:41, a stop at school from 08:05, moving again at 08:50. */
    val olasDay =
        listOf(
            point("07:41", LatLng(52.2200, 21.0000)),
            point("07:55", LatLng(52.2250, 21.0060)),
            point("08:05", LatLng(52.2297, 21.0122)),
            point("08:20", LatLng(52.2297, 21.0123)),
            point("08:35", LatLng(52.2298, 21.0122)),
            point("08:50", LatLng(52.2350, 21.0200)),
            point("09:00", LatLng(52.2400, 21.0250)),
        )

    fun member(
        id: String,
        name: String,
        colour: String,
        role: MemberRole = MemberRole.Parent,
    ): Member = Member(id = id, displayName = name, colour = colour, avatarUrl = null, state = MemberState.Active, role = role)

    fun onMap(
        member: Member,
        ago: Duration,
        place: PlaceName?,
        battery: Int?,
        at: LatLng = LatLng(52.23, 21.01),
        sharing: SharingState = SharingState.Sharing,
        isYou: Boolean = false,
        moving: Boolean? = null,
        silentAtRest: Boolean = false,
    ): MemberOnMap =
        MemberOnMap(
            member = member,
            sharing = sharing,
            pausedUntil = null,
            latest =
                LatestPosition(
                    position = at,
                    accuracyMeters = 20.0,
                    recordedAt = NOW - ago,
                    batteryPercent = battery,
                    moving = moving,
                    placeName = place,
                    silentAtRest = silentAtRest,
                ),
            isYou = isYou,
        )

    /** A position of today's at [time], UTC. */
    fun point(
        time: String,
        at: LatLng,
    ): PathPoint = PathPoint(position = at, accuracyMeters = 20.0, recordedAt = Instant.parse("2026-12-19T$time:00Z"))
}
