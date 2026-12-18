package com.nothomealone.time

import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class FamilyTimeZoneTest {
    private val warsaw = TimeZone.of("Europe/Warsaw")

    private fun signedIn(familyZone: String?) =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.example")),
            member = SignedInMember(id = "ann", displayName = "Ann", isAdmin = false),
            family = Family(name = "Home", timeZone = familyZone),
        )

    @Test
    fun theFamilysZoneIsReadFromTheSession() {
        assertEquals(warsaw, familyTimeZoneIn(signedIn("Europe/Warsaw")))
        assertNull(familyTimeZoneIn(signedIn(null)))
        assertNull(familyTimeZoneIn(SessionState.Starting))
    }

    @Test
    fun aZoneThisPhoneDoesNotKnowCountsAsNone() {
        assertNull(familyTimeZoneIn(signedIn("Mars/Olympus_Mons")))
        assertEquals(deviceTimeZone(), familyTimeZoneOf("Mars/Olympus_Mons"))
    }

    @Test
    fun withoutAFamilyZoneItIsThePhones() {
        assertEquals(warsaw, familyTimeZoneOf("Europe/Warsaw"))
        assertEquals(deviceTimeZone(), familyTimeZoneOf(null))
    }
}
