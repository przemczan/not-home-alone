package com.nothomealone.location

import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.location.data.LocationQueries
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class LocationModuleEntryTest {
    private val mapAndHistory = setOf(LocationQueries.MEMBERS, LocationQueries.HISTORY)

    /** What each live event loads again: a member's position or state changed, so the list and their history. */
    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "location.member-shown" to mapAndHistory,
                "location.member-hidden" to mapAndHistory,
                "location.position-changed" to mapAndHistory,
                LiveProtocol.MODULE_SWITCHED to setOf(LocationQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(LocationQueries.ROOT),
            )

        assertEquals(table, LocationModuleEntry.invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = LocationModuleEntry.liveEvents

        assertEquals(3, events.size)
        assertTrue(events.all { it.startsWith("location.") })
        LiveProtocol.platformEvents.forEach { assertTrue(it !in events, it) }
    }

    @Test
    fun everyKeyIsUnderTheModulesSoSwitchingItOffLoadsThemAgain() {
        LocationModuleEntry.invalidations.values
            .flatten()
            .forEach { assertTrue(it.startsWith(LocationQueries.ROOT), it) }
    }

    @Test
    fun aHistoryLinkOpensTheMembersHistory() {
        assertEquals(LocationHistoryRoute("m2"), route("/location/members/m2/history?day=2026-12-18"))
    }

    /** Location's root is a tab root, never pushed, so the link pushes the member's sharing on a screen of its own. */
    @Test
    fun theSharingLinkPushesTheMembersSharing() {
        assertEquals(LocationSharingRoute, route("/location/sharing"))
    }

    @Test
    fun anyOtherLocationLinkOpensTheMap() {
        listOf("/location", "/location?member=m2", "/location/settings", "/location/members/m2").forEach { assertNull(route(it), it) }
    }

    private fun route(path: String): Any? = LocationModuleEntry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
