package com.nothomealone.calendar.view

import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.view.CalendarViewFixtures.NEW_YORK
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ShownTimeZoneTest {
    @Test
    fun timesShowInTheDevicesZoneWhenItIsTheFamilys() {
        val zone = ShownTimeZone(device = WARSAW, family = TimeZone.of("Europe/Warsaw"))

        assertFalse(zone.differs)
        assertEquals(WARSAW, zone.shown)
        // Nothing to switch to: the options don't offer it.
        assertFalse(zone.copy(familyTimeChosen = true).familyTime)
    }

    @Test
    fun aDeviceElsewhereShowsItsOwnZoneAndOffersFamilyTime() {
        val zone = ShownTimeZone(device = NEW_YORK, family = WARSAW)

        assertTrue(zone.differs)
        assertFalse(zone.familyTime)
        assertEquals(NEW_YORK, zone.shown)
        assertEquals("New York", zone.shownName)
    }

    @Test
    fun familyTimeSwitchesToTheFamilysZoneAndBack() {
        val family = ShownTimeZone(device = NEW_YORK, family = WARSAW, familyTimeChosen = true)

        assertTrue(family.familyTime)
        assertEquals(WARSAW, family.shown)
        assertEquals("Warsaw", family.shownName)
        assertEquals(NEW_YORK, family.copy(familyTimeChosen = false).shown)
    }

    @Test
    fun beforeTheFamilysZoneIsKnownTimesAreTheDevices() {
        val zone = ShownTimeZone(device = NEW_YORK, family = null, familyTimeChosen = true)

        assertFalse(zone.differs)
        assertEquals(NEW_YORK, zone.shown)
    }

    @Test
    fun theFamilysZoneIsReadFromTheSession() {
        assertEquals(WARSAW, shownTimeZoneOf(signedIn("Europe/Warsaw"), NEW_YORK, familyTimeChosen = true).shown)
        assertNull(shownTimeZoneOf(SessionState.NoServer(), NEW_YORK, familyTimeChosen = true).family)
    }

    @Test
    fun aFamilyZoneThisPhoneDoesNotKnowShowsTheDevicesWithoutTheBar() {
        val zone = shownTimeZoneOf(signedIn("Mars/Olympus_Mons"), NEW_YORK, familyTimeChosen = true)

        assertNull(zone.family)
        assertFalse(zone.differs)
        assertEquals(NEW_YORK, zone.shown)
    }

    @Test
    fun familyTimeIsOneChoiceForTheAppsWholeRun() {
        val choice = FamilyTimeChoice()
        assertFalse(choice.chosen.value)

        choice.choose(true)

        assertTrue(choice.chosen.value)
    }

    private fun signedIn(familyZone: String) =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.example")),
            member = SignedInMember(id = "ann", displayName = "Ann", isAdmin = false),
            family = Family(name = "Home", timeZone = familyZone),
        )
}
