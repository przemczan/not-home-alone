package com.nothomealone.time

import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class WeeksTest {
    private fun day(text: String) = LocalDate.parse(text)

    @Test
    fun weeksStartOnMonday() {
        assertEquals(day("2026-12-14"), weekStart(day("2026-12-14")))
        assertEquals(day("2026-12-14"), weekStart(day("2026-12-16")))
        assertEquals(day("2026-12-14"), weekStart(day("2026-12-20")))
    }

    @Test
    fun weeksEndOnSunday() {
        assertEquals(day("2026-12-20"), weekEnd(day("2026-12-14")))
        assertEquals(day("2026-12-20"), weekEnd(day("2026-12-20")))
        assertEquals(day("2027-01-03"), weekEnd(day("2026-12-29")))
    }
}
