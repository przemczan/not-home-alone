package com.nothomealone.language

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ResolveAppLanguageTest {
    @Test
    fun thePhonesChoiceComesFirst() {
        assertEquals("en", resolveAppLanguage(phoneLanguage = "en", memberLanguage = "pl", instanceLanguage = "pl"))
    }

    @Test
    fun withNoChoiceTheProfilesLanguageShows() {
        assertEquals("pl", resolveAppLanguage(phoneLanguage = null, memberLanguage = "pl", instanceLanguage = "en"))
    }

    @Test
    fun aProfileWithNoLanguageFollowsTheInstance() {
        assertEquals("pl", resolveAppLanguage(phoneLanguage = null, memberLanguage = null, instanceLanguage = "pl"))
    }

    @Test
    fun aLanguageTheAppIsntTranslatedIntoIsSkipped() {
        assertEquals("en", resolveAppLanguage(phoneLanguage = "de", memberLanguage = "fr", instanceLanguage = "en"))
    }

    @Test
    fun withNothingKnownTheSystemsLanguageStands() {
        assertNull(resolveAppLanguage(phoneLanguage = null, memberLanguage = null, instanceLanguage = null))
    }
}
