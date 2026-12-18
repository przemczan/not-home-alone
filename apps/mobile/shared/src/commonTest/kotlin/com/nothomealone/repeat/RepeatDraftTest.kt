package com.nothomealone.repeat

import kotlinx.datetime.DayOfWeek.FRIDAY
import kotlinx.datetime.DayOfWeek.MONDAY
import kotlinx.datetime.DayOfWeek.THURSDAY
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull
import kotlin.test.assertSame

class RepeatDraftTest {
    // 17 December 2026 is a Thursday.
    private val thursday17 = LocalDate(2026, 12, 17)
    private val weekly = Repeat.Weekly(interval = 2, weekdays = setOf(MONDAY, THURSDAY), ends = RepeatEnd.On(LocalDate(2026, 12, 31)))

    @Test
    fun weeksStartOnTheFirstDatesWeekdayAndMonthsOnItsDay() {
        assertEquals(setOf(THURSDAY), noRepeat.withUnit(RepeatUnit.Week, thursday17).weekdays)
        assertEquals("17", noRepeat.withUnit(RepeatUnit.Month, thursday17).dayOfMonth)
        assertSame(noRepeat, repeatDraftOf(weekly).withUnit(null, thursday17))
    }

    @Test
    fun theLastWeekdayStaysChosen() {
        val thursday = noRepeat.withUnit(RepeatUnit.Week, thursday17)
        assertSame(thursday, thursday.toggleWeekday(THURSDAY))
        assertEquals(setOf(MONDAY), thursday.toggleWeekday(MONDAY).toggleWeekday(THURSDAY).weekdays)
    }

    @Test
    fun aWeekdayThatMustStayStaysChosen() {
        val both = noRepeat.withUnit(RepeatUnit.Week, thursday17).toggleWeekday(MONDAY)
        assertSame(both, both.toggleWeekday(THURSDAY, kept = THURSDAY))
        assertEquals(setOf(THURSDAY), both.toggleWeekday(MONDAY, kept = THURSDAY).weekdays)
    }

    @Test
    fun aRuleMovesWithItsFirstDate() {
        // From Thursday 17 to Friday 18 December 2026.
        assertEquals(setOf(MONDAY, FRIDAY), (weekly.withFirstDate(thursday17, LocalDate(2026, 12, 18)) as Repeat.Weekly).weekdays)
        // Onto a weekday already chosen.
        assertEquals(setOf(MONDAY), (weekly.withFirstDate(thursday17, LocalDate(2026, 12, 21)) as Repeat.Weekly).weekdays)
        val monthly = Repeat.Monthly(interval = 1, dayOfMonth = 17, ends = RepeatEnd.Never)
        assertEquals(monthly.copy(dayOfMonth = 20), monthly.withFirstDate(thursday17, LocalDate(2026, 12, 20)))
        assertSame(monthly, monthly.withFirstDate(thursday17, thursday17))
        val yearly = Repeat.Yearly(interval = 1, ends = RepeatEnd.Never)
        assertSame(yearly, yearly.withFirstDate(thursday17, LocalDate(2026, 12, 20)))
    }

    @Test
    fun itSavesTheRuleItWasMadeFrom() {
        assertEquals(weekly, repeatDraftOf(weekly).toRepeat())
        val monthly = Repeat.Monthly(interval = 3, dayOfMonth = 31, ends = RepeatEnd.After(5))
        assertEquals(monthly, repeatDraftOf(monthly).toRepeat())
        assertNull(noRepeat.toRepeat())
    }

    @Test
    fun typedNumbersStayWithinTheirBounds() {
        val draft = noRepeat.withUnit(RepeatUnit.Day, thursday17).copy(interval = "250", ends = RepeatEndKind.After, times = "0")
        assertEquals(Repeat.Daily(interval = 99, ends = RepeatEnd.After(1)), draft.toRepeat())
        assertEquals(1, whole("", REPEAT_INTERVAL_MAX))
        assertEquals(2, whole("2.5", REPEAT_INTERVAL_MAX))
    }

    @Test
    fun onADateWithNoDayChosenNeverEnds() {
        val draft = noRepeat.withUnit(RepeatUnit.Year, thursday17).copy(ends = RepeatEndKind.On)
        assertEquals(Repeat.Yearly(interval = 1, ends = RepeatEnd.Never), draft.toRepeat())
    }

    @Test
    fun rulesAreEqualWhateverTheOrderOfTheirWeekdays() {
        assertEquals(weekly, weekly.copy(weekdays = setOf(THURSDAY, MONDAY)))
        assertNotEquals<Repeat>(weekly, weekly.copy(interval = 3))
    }
}
