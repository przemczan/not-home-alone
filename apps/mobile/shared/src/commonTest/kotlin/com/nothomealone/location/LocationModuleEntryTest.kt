package com.nothomealone.location

import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import com.nothomealone.location.data.LocationQueries
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.reminders.FakeRemindersRepository
import com.nothomealone.location.reminders.RemindAtPlaceAction
import com.nothomealone.location.setup.FakePhoneSetup
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModulePermission
import com.nothomealone.shell.itemactions.offeredItemActions
import kotlinx.coroutines.flow.emptyFlow
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock

class LocationModuleEntryTest {
    private val entry =
        LocationModuleEntry(
            RemindAtPlaceAction(
                FakeRemindersRepository(),
                emptyFlow(),
                SendingWithoutSharing(canSend = true),
                FakePhoneSetup(),
                Clock.System,
            ),
        )
    private val mapAndHistory = setOf(LocationQueries.MEMBERS, LocationQueries.HISTORY)
    private val places =
        setOf(
            LocationQueries.PLACES,
            LocationQueries.PLACE_ALERTS,
            LocationQueries.CONNECTIONS_CHOICE,
            LocationQueries.MEMBERS,
            LocationQueries.REMINDERS,
        )

    /**
     * What each live event loads again: a member's position or state changed, so the list and their history; a place
     * changed or went, so the places, the member's alerts and the map's lines naming the places; the map's source
     * changed, so the map in every look; a notification, which tells of a change to what connections may know. The
     * member's own reminders load again with their own event, and when a place or whom they are shown changes.
     */
    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val table =
            mapOf(
                "location.member-shown" to mapAndHistory + LocationQueries.REMINDERS,
                "location.member-hidden" to mapAndHistory + LocationQueries.REMINDERS,
                "location.position-changed" to mapAndHistory,
                "location.place-changed" to places,
                "location.place-deleted" to places,
                "location.map-changed" to setOf(LocationQueries.MAP),
                "location.reminders-changed" to setOf(LocationQueries.REMINDERS),
                "location.own-location-changed" to
                    setOf(LocationQueries.SHARING, LocationQueries.CONNECTIONS_CHOICE, LocationQueries.MEMBERS),
                LiveProtocol.NOTIFICATIONS_CHANGED to setOf(LocationQueries.CONNECTIONS_CHOICE),
                LiveProtocol.MODULE_SWITCHED to setOf(LocationQueries.ROOT),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(LocationQueries.ROOT),
            )

        assertEquals(table, entry.invalidations)
    }

    @Test
    fun itSubscribesToItsOwnEventsOnlyNotThePlatforms() {
        val events = entry.liveEvents

        assertEquals(8, events.size)
        assertTrue(events.all { it.startsWith("location.") })
        LiveProtocol.platformEvents.forEach { assertTrue(it !in events, it) }
    }

    @Test
    fun everyKeyIsUnderTheModulesSoSwitchingItOffLoadsThemAgain() {
        entry.invalidations.values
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

    /** A reminder's notification opens it over the list. */
    @Test
    fun aReminderLinkOpensTheReminder() {
        assertEquals(LocationRemindersRoute, route("/location/reminders"))
        assertEquals(LocationReminderRoute("r1"), route("/location/reminders/r1"))
    }

    @Test
    fun anyOtherLocationLinkOpensTheMap() {
        listOf("/location", "/location?member=m2", "/location/settings", "/location/members/m2", "/location/places").forEach {
            assertNull(route(it), it)
        }
    }

    /** Only its owner sees a reminder, so whoever may look at Location sets one on a private task too. */
    @Test
    fun aPrivateItemCanBeRemindedOfWithViewOnly() {
        val access = mapOf(ModuleKeys.LOCATION to ModuleAccess.Open(ModulePermission.View))

        assertEquals(listOf(entry.itemAction), offeredItemActions(listOf(entry), access, ModuleKeys.TASKS, private = true))
    }

    private fun route(path: String): Any? = entry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
