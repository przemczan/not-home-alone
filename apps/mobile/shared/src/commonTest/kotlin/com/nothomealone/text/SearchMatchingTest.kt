package com.nothomealone.text

import kotlin.test.Test
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class SearchMatchingTest {
    @Test
    fun aListIsSearchedWithoutCaseOrAccents() {
        assertTrue("Żółty ser".isFoundBy("zolty"))
        assertTrue("Lodz trip".isFoundBy("ŁÓDŹ"))
        assertFalse("Milk".isFoundBy("mleko"))
    }
}
