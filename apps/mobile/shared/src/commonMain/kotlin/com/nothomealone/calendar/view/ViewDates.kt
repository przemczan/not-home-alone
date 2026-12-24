package com.nothomealone.calendar.view

import com.nothomealone.calendar.data.OccurrenceRange
import com.nothomealone.time.weekEnd
import com.nothomealone.time.weekStart
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import kotlinx.datetime.plus

/**
 * The calendar's views, as its options offer them: the agenda, which lists the picked day under its week's dates, a
 * day's or a week's hours, or the month.
 */
enum class CalendarView {
    Agenda,
    Day,
    Week,
    Month,
    ;

    companion object {
        /** The view the calendar opens in. */
        val Default: CalendarView = Agenda
    }
}

/** The days a view shows, both included. */
data class ViewRange(
    val from: LocalDate,
    val to: LocalDate,
) {
    operator fun contains(day: LocalDate): Boolean = day in from..to
}

private fun monthStart(date: LocalDate): LocalDate = LocalDate(date.year, date.month, 1)

private fun monthEnd(date: LocalDate): LocalDate = monthStart(date).plus(1, DateTimeUnit.MONTH).minus(1, DateTimeUnit.DAY)

/**
 * The days [view] shows for [date]: the day; its week from Monday; or its month padded to whole weeks from Monday,
 * four to six of them. The agenda covers the month's days too, so opening the month from it loads nothing.
 */
fun visibleRange(
    view: CalendarView,
    date: LocalDate,
): ViewRange =
    when (view) {
        CalendarView.Day -> ViewRange(date, date)
        CalendarView.Week -> ViewRange(weekStart(date), weekEnd(date))
        CalendarView.Agenda, CalendarView.Month -> ViewRange(weekStart(monthStart(date)), weekEnd(monthEnd(date)))
    }

/**
 * The day the view shows after [steps] moves forward (back, when negative) from [date]: a day, a week, as the agenda's
 * dates are a week, or a month, on the same day of the month or the month's last (31 January goes to 28 February).
 */
fun stepDate(
    view: CalendarView,
    date: LocalDate,
    steps: Int,
): LocalDate =
    when (view) {
        CalendarView.Day -> date.plus(steps, DateTimeUnit.DAY)
        CalendarView.Agenda, CalendarView.Week -> date.plus(steps, DateTimeUnit.WEEK)
        CalendarView.Month -> date.plus(steps, DateTimeUnit.MONTH)
    }

/**
 * The occurrences to load for [view] at [date]: its days, cut in [shownZone], and for a day its whole week, whose dots
 * show over it; with [takingPart], only the events the member takes part in.
 */
fun occurrenceRangeOf(
    view: CalendarView,
    date: LocalDate,
    shownZone: TimeZone,
    takingPart: Boolean,
): OccurrenceRange {
    val range = visibleRange(if (view == CalendarView.Day) CalendarView.Week else view, date)
    return OccurrenceRange(from = range.from, to = range.to, timeZone = shownZone.id, takingPart = takingPart)
}
