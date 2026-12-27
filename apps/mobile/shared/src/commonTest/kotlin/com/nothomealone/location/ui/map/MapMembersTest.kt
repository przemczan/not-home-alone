package com.nothomealone.location.ui.map

import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.LatLng
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.hours
import kotlin.time.Duration.Companion.minutes

class MapMembersTest {
    @Test
    fun thoseSharingComeLowBatteryFirstAndThosePausedOrNotSharingByName() {
        val members = mapMembersOf(LocationStates.everyState.reversed(), LocationStates.NOW)

        // Tomek was last seen 3 hours ago, low on battery; Ola's location went off 33 minutes ago.
        assertEquals(listOf("m3", "m2"), members.sharing.map { it.member.id })
        // Ewa, then Jan.
        assertEquals(listOf("m5", "m4"), members.notOnMap.map { it.member.id })
    }

    @Test
    fun aPhoneLowOnBatteryComesBeforeNewerPositions() {
        val low = LocationStates.onMap(LocationStates.jan, ago = 50.minutes, place = null, battery = 14)
        val newer = LocationStates.onMap(LocationStates.ola, ago = 1.minutes, place = null, battery = 15)

        val members = mapMembersOf(listOf(newer, low), LocationStates.NOW)

        assertEquals(listOf("m4", "m2"), members.sharing.map { it.member.id })
        assertEquals(listOf("m4"), members.lowOnBattery.map { it.member.id })
    }

    @Test
    fun whoeverIsMovingComesAfterLowBatteriesAndBeforeNewerPositions() {
        val low = LocationStates.onMap(LocationStates.jan, ago = 50.minutes, place = null, battery = 14, moving = false)
        val moving = LocationStates.onMap(LocationStates.tomek, ago = 5.minutes, place = null, battery = 90, moving = true)
        val newer = LocationStates.onMap(LocationStates.ola, ago = 1.minutes, place = null, battery = 90)
        val movedLongAgo = LocationStates.onMap(LocationStates.ewa, ago = 121.minutes, place = null, battery = 90, moving = true)

        val members = mapMembersOf(listOf(movedLongAgo, newer, moving, low), LocationStates.NOW)

        assertEquals(listOf("m4", "m3", "m2", "m5"), members.sharing.map { it.member.id })
        assertEquals(listOf("m3"), members.moving.map { it.member.id })
    }

    @Test
    fun aMemberWithNoPositionYetComesAfterThoseWithOne() {
        val noPosition = MemberOnMap(LocationStates.ewa, SharingState.Sharing, pausedUntil = null, latest = null)

        val members = mapMembersOf(listOf(noPosition) + LocationStates.sharing, LocationStates.NOW)

        assertEquals(listOf("m4", "m2", "m3", "m5"), members.sharing.map { it.member.id })
        assertEquals(listOf("m4", "m2", "m3"), members.watchedIds)
    }

    @Test
    fun aChildsLocationOffStaysOnTheMapFadedAsDoesAPhoneThatStoppedSending() {
        val members = mapMembersOf(LocationStates.everyState, LocationStates.NOW)

        val pins = memberPins(members, selectedId = "m3", now = LocationStates.NOW)

        assertEquals(listOf("m3", "m2"), pins.map { it.memberId })
        assertTrue(pins.all { it.faded })
        assertEquals(listOf(true, false), pins.map { it.selected })
    }

    @Test
    fun aFreshPositionIsNotFaded() {
        val fresh = LocationStates.onMap(LocationStates.ola, ago = 119.minutes, place = null, battery = null)

        val pins = memberPins(mapMembersOf(listOf(fresh), LocationStates.NOW), selectedId = null, now = LocationStates.NOW)

        assertEquals(listOf(false), pins.map { it.faded })
    }

    @Test
    fun aPhoneSilentAtRestFadesOnlyAfterADay() {
        val latest =
            listOf(23.hours, 25.hours).map { ago ->
                LocationStates.onMap(LocationStates.ola, ago, place = null, battery = null, silentAtRest = true).latest!!
            }

        assertEquals(listOf(false, true), latest.map { isStale(it, LocationStates.NOW) })
    }

    @Test
    fun nobodySharingIsTheEmptyState() {
        assertTrue(mapMembersOf(emptyList(), LocationStates.NOW).isEmpty)
    }

    /** You are your own dot and chip: never a row, a marker of the others or a phone the map watches (design 1.5). */
    @Test
    fun youAreKeptApartFromTheOthers() {
        val youPaused = LocationStates.you.copy(sharing = SharingState.Paused)
        val members = mapMembersOf(listOf(youPaused) + LocationStates.sharing.take(1), LocationStates.NOW)

        assertEquals("m1", members.you?.member?.id)
        assertEquals(listOf("m2"), members.sharing.map { it.member.id })
        assertTrue(members.notOnMap.isEmpty())
        assertEquals(listOf("m2"), memberPins(members, selectedId = null, now = LocationStates.NOW).map { it.memberId })
        assertTrue(mapMembersOf(listOf(LocationStates.you), LocationStates.NOW).isEmpty)
    }

    @Test
    fun thoseAtOnePlaceShareAMarkerButNotTheOneWhoseCardIsOpenNorAFadedOne() {
        fun pin(
            id: String,
            placeId: String?,
            selected: Boolean = false,
            faded: Boolean = false,
        ) = MemberPin(id, id, "teal", LatLng(52.2, 21.0), 20.0, faded, selected, placeId = placeId)

        val groups =
            markerGroups(
                listOf(
                    pin("ola", "school"),
                    pin("tomek", null),
                    pin("hania", "school"),
                    pin("jan", "school", selected = true),
                    pin("ewa", "school", faded = true),
                ),
            )

        assertEquals(listOf(sharedMarkerId("school"), "tomek", "jan", "ewa"), groups.map { it.id })
        assertEquals(listOf("ola", "hania"), groups.first().pins.map { it.memberId })
    }
}
