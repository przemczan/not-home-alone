package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.OccurrenceRange
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.isoDayNumber
import kotlinx.datetime.minus
import kotlinx.datetime.plus

/** The calendar's views (design 10.1 to 10.4): a month grid, a week's or a day's time grid, or the month as a list. */
enum class CalendarView {
    Month,
    Week,
    Day,
    List,
    ;

    companion object {
        /** The view the calendar opens in. */
        val Default: CalendarView = Month
    }
}

/** The days a view shows, both included. */
data class ViewRange(
    val from: LocalDate,
    val to: LocalDate,
) {
    operator fun contains(day: LocalDate): Boolean = day in from..to
}

private const val DAYS_IN_WEEK = 7

/** The Monday of [date]'s week: weeks start on Monday. */
fun weekStart(date: LocalDate): LocalDate = date.minus(date.dayOfWeek.isoDayNumber - DayOfWeek.MONDAY.isoDayNumber, DateTimeUnit.DAY)

/** The Sunday ending [date]'s week. */
fun weekEnd(date: LocalDate): LocalDate = weekStart(date).plus(DAYS_IN_WEEK - 1, DateTimeUnit.DAY)

private fun monthStart(date: LocalDate): LocalDate = LocalDate(date.year, date.month, 1)

private fun monthEnd(date: LocalDate): LocalDate = monthStart(date).plus(1, DateTimeUnit.MONTH).minus(1, DateTimeUnit.DAY)

/**
 * The days [view] shows for [date]: the day; its week from Monday; its month padded to whole weeks from Monday,
 * four to six of them; or, for the list, the month's own days.
 */
fun visibleRange(
    view: CalendarView,
    date: LocalDate,
): ViewRange =
    when (view) {
        CalendarView.Day -> ViewRange(date, date)
        CalendarView.Week -> ViewRange(weekStart(date), weekEnd(date))
        CalendarView.Month -> ViewRange(weekStart(monthStart(date)), weekEnd(monthEnd(date)))
        CalendarView.List -> ViewRange(monthStart(date), monthEnd(date))
    }

/**
 * The day the view shows after [steps] moves forward (back, when negative) from [date]: a day, a week, or a month,
 * on the same day of the month or the month's last (31 January goes to 28 February).
 */
fun stepDate(
    view: CalendarView,
    date: LocalDate,
    steps: Int,
): LocalDate =
    when (view) {
        CalendarView.Day -> date.plus(steps, DateTimeUnit.DAY)
        CalendarView.Week -> date.plus(steps, DateTimeUnit.WEEK)
        CalendarView.Month, CalendarView.List -> date.plus(steps, DateTimeUnit.MONTH)
    }

/**
 * The occurrences to load for [view] at [date]: its days, cut in [shownZone]; with [takingPart], only the events
 * the member takes part in.
 */
fun occurrenceRangeOf(
    view: CalendarView,
    date: LocalDate,
    shownZone: TimeZone,
    takingPart: Boolean,
): OccurrenceRange {
    val range = visibleRange(view, date)
    return OccurrenceRange(from = range.from, to = range.to, timeZone = shownZone.id, takingPart = takingPart)
}
