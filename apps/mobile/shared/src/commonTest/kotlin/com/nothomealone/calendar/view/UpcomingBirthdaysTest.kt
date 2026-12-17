package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.UpcomingBirthday
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import kotlin.test.Test
import kotlin.test.assertEquals

class UpcomingBirthdaysTest {
    private val today = LocalDate(2026, 12, 15)

    @Test
    fun todaysCardAsksForTodayAndTheSixDaysAfterIt() {
        assertEquals(BirthdayRange(today, LocalDate(2026, 12, 21)), birthdayWeekFrom(today))
    }

    @Test
    fun upcomingBirthdaysAsksForTwelveMonths() {
        assertEquals(BirthdayRange(today, LocalDate(2027, 12, 14)), birthdayYearFrom(today))
    }

    @Test
    fun theCardNamesAtMostThreeOfTheNearest() {
        val birthdays = (15..20).map { profile("m$it", LocalDate(2026, 12, it)) }
        assertEquals(birthdays.take(3), nearestBirthdays(birthdays))
        assertEquals(birthdays.take(2), nearestBirthdays(birthdays.take(2)))
    }

    @Test
    fun birthdaysAreGroupedByMonthInOrderAcrossTheYearsEnd() {
        val december = profile("m1", LocalDate(2026, 12, 19))
        val decemberToo = event("e1", LocalDate(2026, 12, 30))
        val march = profile("m2", LocalDate(2027, 3, 2))
        val nextDecember = profile("m3", LocalDate(2027, 12, 1))

        assertEquals(
            listOf(
                BirthdayMonth(2026, Month.DECEMBER, listOf(december, decemberToo)),
                BirthdayMonth(2027, Month.MARCH, listOf(march)),
                BirthdayMonth(2027, Month.DECEMBER, listOf(nextDecember)),
            ),
            birthdaysByMonth(listOf(december, decemberToo, march, nextDecember)),
        )
    }

    @Test
    fun aBirthdayIsTodayTomorrowOrInSoManyDays() {
        assertEquals(BirthdayWhen.Today, birthdayWhen(today, today))
        assertEquals(BirthdayWhen.Tomorrow, birthdayWhen(LocalDate(2026, 12, 16), today))
        assertEquals(BirthdayWhen.Later(LocalDate(2026, 12, 19), 4), birthdayWhen(LocalDate(2026, 12, 19), today))
    }

    private fun profile(
        memberId: String,
        date: LocalDate,
    ) = UpcomingBirthday.Profile(memberId, "Member $memberId", date, turns = 12)

    private fun event(
        eventId: String,
        date: LocalDate,
    ) = UpcomingBirthday.Event(eventId, occurrence = "$date", title = "Grandma", date = date, turns = null)
}
