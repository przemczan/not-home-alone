package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.calendar.view.CalendarViewFixtures.WARSAW
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ViewDatesTest {
    private fun day(text: String) = LocalDate.parse(text)

    private fun range(
        from: String,
        to: String,
    ) = ViewRange(day(from), day(to))

    @Test
    fun theArrowsStepByADayAWeekOrAMonth() {
        assertEquals(day("2027-01-01"), stepDate(CalendarView.Day, day("2026-12-31"), 1))
        assertEquals(day("2026-12-07"), stepDate(CalendarView.Week, day("2026-12-14"), -1))
        assertEquals(day("2026-02-28"), stepDate(CalendarView.Month, day("2026-01-31"), 1))
        assertEquals(day("2026-02-22"), stepDate(CalendarView.Agenda, day("2026-03-15"), -3))
    }

    @Test
    fun theDayAndTheWeekShowTheirDays() {
        assertEquals(range("2026-12-16", "2026-12-16"), visibleRange(CalendarView.Day, day("2026-12-16")))
        assertEquals(range("2026-12-14", "2026-12-20"), visibleRange(CalendarView.Week, day("2026-12-16")))
        assertEquals(range("2026-12-28", "2027-01-03"), visibleRange(CalendarView.Week, day("2027-01-03")))
    }

    @Test
    fun theMonthIsPaddedToWholeWeeksFromMonday() {
        // December 2026 starts on a Tuesday and ends on a Thursday.
        assertEquals(range("2026-11-30", "2027-01-03"), visibleRange(CalendarView.Month, day("2026-12-16")))
        // June 2026 starts on a Monday.
        assertEquals(range("2026-06-01", "2026-07-05"), visibleRange(CalendarView.Month, day("2026-06-30")))
        // February 2026 starts on a Sunday and ends on a Saturday: six rows.
        assertEquals(range("2026-01-26", "2026-03-01"), visibleRange(CalendarView.Month, day("2026-02-01")))
        // February 2027 is four whole weeks from a Monday.
        assertEquals(range("2027-02-01", "2027-02-28"), visibleRange(CalendarView.Month, day("2027-02-10")))
    }

    @Test
    fun theAgendaCoversTheMonthsDaysSoTheMonthOpensWithoutALoad() {
        val date = day("2026-12-16")
        assertEquals(visibleRange(CalendarView.Month, date), visibleRange(CalendarView.Agenda, date))
    }

    @Test
    fun aRangeSaysWhetherTodayIsInIt() {
        val week = visibleRange(CalendarView.Week, day("2026-12-16"))

        assertTrue(day("2026-12-20") in week)
        assertFalse(day("2026-12-21") in week)
    }

    @Test
    fun theRangeToLoadIsTheViewsDaysInTheShownZone() {
        assertEquals(
            OccurrenceRange(day("2026-11-30"), day("2027-01-03"), "Europe/Warsaw", takingPart = true),
            occurrenceRangeOf(CalendarView.Month, day("2026-12-16"), WARSAW, takingPart = true),
        )
    }

    @Test
    fun aDayLoadsItsWeekForTheDotsOverIt() {
        assertEquals(
            OccurrenceRange(day("2026-12-14"), day("2026-12-20"), "Europe/Warsaw", takingPart = false),
            occurrenceRangeOf(CalendarView.Day, day("2026-12-16"), WARSAW, takingPart = false),
        )
    }

    @Test
    fun theCalendarOpensOnTheAgenda() {
        assertEquals(CalendarView.Agenda, CalendarView.Default)
    }
}
