package com.nothomealone.location.phone

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class WakeUpConditionsTest {
    @Test
    fun aPhoneThatLacksAnyOfThemIsNotSilentAtRest() {
        val all = WakeUpConditions(always = true, precise = true, backgroundRefresh = true, watched = true)

        assertTrue(all.met)
        assertFalse(all.copy(always = false).met)
        assertFalse(all.copy(precise = false).met)
        assertFalse(all.copy(backgroundRefresh = false).met)
        assertFalse(all.copy(watched = false).met)
    }
}
