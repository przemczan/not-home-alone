package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.UpcomingBirthday
import kotlinx.datetime.DatePeriod
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import kotlinx.datetime.daysUntil
import kotlinx.datetime.plus

/*
 * Which birthdays Today's card and Upcoming birthdays show, as the web's today-birthdays.ts and birthday-parts.tsx
 * pick them. The server gives them by date then name.
 */

/** How many days, today included, Today's card looks ahead for birthdays. */
const val TODAY_BIRTHDAY_DAYS = 7

/** How many of those birthdays the card names; "Show all birthdays" leads to the rest. */
const val TODAY_BIRTHDAY_COUNT = 3

/** How many days, today included, Upcoming birthdays covers: 12 months. */
const val UPCOMING_BIRTHDAY_DAYS = 365

/** The days from [from] to [to], both included, that one list of birthdays covers. */
data class BirthdayRange(
    val from: LocalDate,
    val to: LocalDate,
)

/** The week Today's card asks for: [today] and the 6 days after it. */
fun birthdayWeekFrom(today: LocalDate): BirthdayRange = BirthdayRange(today, today.plus(DatePeriod(days = TODAY_BIRTHDAY_DAYS - 1)))

/** The 12 months Upcoming birthdays asks for: [today] and the 364 days after it. */
fun birthdayYearFrom(today: LocalDate): BirthdayRange = BirthdayRange(today, today.plus(DatePeriod(days = UPCOMING_BIRTHDAY_DAYS - 1)))

/** The nearest of [birthdays], as many as Today's card names. */
fun nearestBirthdays(birthdays: List<UpcomingBirthday>): List<UpcomingBirthday> = birthdays.take(TODAY_BIRTHDAY_COUNT)

/** One month's birthdays in Upcoming birthdays, under the month's header. */
data class BirthdayMonth(
    val year: Int,
    val month: Month,
    val birthdays: List<UpcomingBirthday>,
)

/** [birthdays], in date order, grouped by month, the months in order; a month without one isn't there. */
fun birthdaysByMonth(birthdays: List<UpcomingBirthday>): List<BirthdayMonth> =
    birthdays
        .groupBy { it.date.year to it.date.month }
        .map { (yearAndMonth, inMonth) -> BirthdayMonth(yearAndMonth.first, yearAndMonth.second, inMonth) }

/** When a birthday is, from [today]: today, tomorrow, or a later day. */
sealed interface BirthdayWhen {
    data object Today : BirthdayWhen

    data object Tomorrow : BirthdayWhen

    data class Later(
        val date: LocalDate,
        /** How many days away it is, 2 or more. */
        val inDays: Int,
    ) : BirthdayWhen
}

fun birthdayWhen(
    date: LocalDate,
    today: LocalDate,
): BirthdayWhen =
    when (val days = today.daysUntil(date)) {
        0 -> BirthdayWhen.Today
        1 -> BirthdayWhen.Tomorrow
        else -> BirthdayWhen.Later(date, days)
    }
