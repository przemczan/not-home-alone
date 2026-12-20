package com.nothomealone.location.ui.map

import com.nothomealone.location.LocationStates
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Duration.Companion.minutes

class MapMembersTest {
    @Test
    fun thoseSharingComeNewestFirstAndThosePausedOrNotSharingByName() {
        val members = mapMembersOf(LocationStates.everyState.reversed())

        // Ola's location went off 33 minutes ago; Tomek was last seen 3 hours ago.
        assertEquals(listOf("m2", "m3"), members.sharing.map { it.member.id })
        // Ewa, then Jan.
        assertEquals(listOf("m5", "m4"), members.notOnMap.map { it.member.id })
    }

    @Test
    fun aMemberWithNoPositionYetComesAfterThoseWithOne() {
        val noPosition = MemberOnMap(LocationStates.ewa, SharingState.Sharing, pausedUntil = null, latest = null)

        val members = mapMembersOf(listOf(noPosition) + LocationStates.sharing)

        assertEquals(listOf("m2", "m3", "m4", "m5"), members.sharing.map { it.member.id })
        assertEquals(listOf("m2", "m3", "m4"), members.watchedIds)
    }

    @Test
    fun aChildsLocationOffStaysOnTheMapFadedAsDoesAPhoneThatStoppedSending() {
        val members = mapMembersOf(LocationStates.everyState)

        val pins = memberPins(members, selectedId = "m3", now = LocationStates.NOW)

        assertEquals(listOf("m2", "m3"), pins.map { it.memberId })
        assertTrue(pins.all { it.faded })
        assertEquals(listOf(false, true), pins.map { it.selected })
    }

    @Test
    fun aFreshPositionIsNotFaded() {
        val fresh = LocationStates.onMap(LocationStates.ola, ago = 119.minutes, place = null, battery = null)

        val pins = memberPins(mapMembersOf(listOf(fresh)), selectedId = null, now = LocationStates.NOW)

        assertEquals(listOf(false), pins.map { it.faded })
    }

    @Test
    fun nobodySharingIsTheEmptyState() {
        assertTrue(mapMembersOf(emptyList()).isEmpty)
    }

    /** You are your own dot and chip: never a row, a marker of the others or a phone the map watches (design 1.5). */
    @Test
    fun youAreKeptApartFromTheOthers() {
        val members = mapMembersOf(listOf(LocationStates.you.copy(sharing = SharingState.Paused)) + LocationStates.sharing.take(1))

        assertEquals("m1", members.you?.member?.id)
        assertEquals(listOf("m2"), members.sharing.map { it.member.id })
        assertTrue(members.notOnMap.isEmpty())
        assertEquals(listOf("m2"), memberPins(members, selectedId = null, now = LocationStates.NOW).map { it.memberId })
        assertTrue(mapMembersOf(listOf(LocationStates.you)).isEmpty)
    }
}
