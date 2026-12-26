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
    private val places = setOf(LocationQueries.PLACES, LocationQueries.PLACE_ALERTS, LocationQueries.MEMBERS, LocationQueries.HOME_OR_AWAY)

    /**
     * What each live event loads again: a member's position or state changed, so the list and their history; a place
     * changed or went, so the places, the member's alerts and the map's lines naming the places; the map's source
     * changed, so the map in every look; a notification, which tells of a change to what connections may know.
     */
    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "location.member-shown" to mapAndHistory,
                "location.member-hidden" to mapAndHistory,
                "location.position-changed" to mapAndHistory,
                "location.place-changed" to places,
                "location.place-deleted" to places,
                "location.map-changed" to setOf(LocationQueries.MAP),
                LiveProtocol.NOTIFICATIONS_CHANGED to setOf(LocationQueries.HOME_OR_AWAY),
                LiveProtocol.MODULE_SWITCHED to setOf(LocationQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(LocationQueries.ROOT),
            )

        assertEquals(table, LocationModuleEntry.invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = LocationModuleEntry.liveEvents

        assertEquals(6, events.size)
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

    /** Location's root is a tab root, never pushed, so the link pushes the map again with Your location open. */
    @Test
    fun theSharingLinkOpensYourLocation() {
        assertEquals(LocationSharingRoute, route("/location/sharing"))
    }

    /** An arrive or leave alert's link, and a place's link from another module, open the place's screen. */
    @Test
    fun aPlaceLinkOpensThePlace() {
        assertEquals(LocationPlaceRoute("p-school"), route("/location/places/p-school"))
    }

    @Test
    fun anyOtherLocationLinkOpensTheMap() {
        listOf("/location", "/location?member=m2", "/location/settings", "/location/members/m2", "/location/places").forEach {
            assertNull(route(it), it)
        }
    }

    private fun route(path: String): Any? = LocationModuleEntry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
