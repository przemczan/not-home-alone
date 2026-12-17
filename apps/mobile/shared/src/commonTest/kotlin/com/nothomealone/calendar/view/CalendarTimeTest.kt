package com.nothomealone.calendar.view

import com.nothomealone.calendar.view.CalendarViewFixtures.NEW_YORK
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

class CalendarTimeTest {
    private fun clock(text: String) = LocalDateTime.parse(text)

    @Test
    fun theWallClockIsTheInstantsTimeInTheZone() {
        val instant = Instant.parse("2026-12-14T23:30:00Z")

        assertEquals(clock("2026-12-15T00:30"), wallClockIn(instant, WARSAW))
        assertEquals(clock("2026-12-14T18:30"), wallClockIn(instant, NEW_YORK))
        assertEquals(LocalDate.parse("2026-12-15"), dayIn(instant, WARSAW))
    }

    @Test
    fun aWallClockIsItsMomentInTheZone() {
        assertEquals(Instant.parse("2026-12-17T09:00:00Z"), instantAt(clock("2026-12-17T10:00"), WARSAW))
        assertEquals(Instant.parse("2026-07-17T08:00:00Z"), instantAt(clock("2026-07-17T10:00"), WARSAW))
    }

    @Test
    fun aTimeTheClockSkipsLandsAfterTheGap() {
        // Warsaw springs forward from 02:00 to 03:00 on 29 March 2026: 02:30 is 03:30 summer time.
        val moment = instantAt(clock("2026-03-29T02:30"), WARSAW)

        assertEquals(Instant.parse("2026-03-29T01:30:00Z"), moment)
        assertEquals(clock("2026-03-29T03:30"), wallClockIn(moment, WARSAW))
    }

    @Test
    fun wallClockArithmeticIgnoresChangesOfTime() {
        assertEquals(clock("2026-03-29T03:30"), wallClockPlus(clock("2026-03-29T01:30"), 120))
        assertEquals(clock("2027-01-01T00:30"), wallClockPlus(clock("2026-12-31T23:30"), 60))
        assertEquals(-90L, wallMinutesBetween(clock("2026-12-17T10:00"), clock("2026-12-17T08:30")))
    }

    @Test
    fun aZoneIsNamedAsPeopleSayIt() {
        assertEquals("New York", zoneName("America/New_York"))
        assertEquals("Warsaw", zoneName("Europe/Warsaw"))
        assertEquals("UTC", zoneName("UTC"))
    }

    @Test
    fun anEventsOwnTimesAreReadAndWrittenAsTheServerHasThem() {
        assertEquals(clock("2026-10-19T18:00"), eventLocalTimeOf("2026-10-19T18:00"))
        assertEquals(clock("2026-12-24T00:00"), eventLocalTimeOf("2026-12-24"))
        assertEquals("2026-10-19T08:05", eventLocalTime(clock("2026-10-19T08:05")))
        assertEquals("2026-12-24", eventLocalDate(LocalDate.parse("2026-12-24")))
    }
}
