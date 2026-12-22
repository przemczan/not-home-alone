package com.nothomealone.calendar.ui.components

import androidx.compose.runtime.Composable
import com.nothomealone.calendar.view.CalendarView
import com.nothomealone.calendar.view.ViewEvent
import com.nothomealone.calendar.view.ViewRange
import com.nothomealone.calendar.view.ViewTarget
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_all_day
import com.nothomealone.resources.calendar_birthdays_mobile_profile
import com.nothomealone.resources.calendar_birthdays_turns
import com.nothomealone.resources.calendar_views_mobile_month_title
import com.nothomealone.resources.calendar_views_mobile_months_april
import com.nothomealone.resources.calendar_views_mobile_months_august
import com.nothomealone.resources.calendar_views_mobile_months_december
import com.nothomealone.resources.calendar_views_mobile_months_february
import com.nothomealone.resources.calendar_views_mobile_months_january
import com.nothomealone.resources.calendar_views_mobile_months_july
import com.nothomealone.resources.calendar_views_mobile_months_june
import com.nothomealone.resources.calendar_views_mobile_months_march
import com.nothomealone.resources.calendar_views_mobile_months_may
import com.nothomealone.resources.calendar_views_mobile_months_november
import com.nothomealone.resources.calendar_views_mobile_months_october
import com.nothomealone.resources.calendar_views_mobile_months_september
import com.nothomealone.resources.mobile_dates_date
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.text.shortMonthName
import com.nothomealone.today.greetingName
import com.nothomealone.today.monthName
import com.nothomealone.today.weekdayName
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/*
 * The calendar root's words for days, ranges and items, in the app's language.
 */

/** The month's name standing alone, as a title: "December", "Grudzień". */
private fun standaloneMonthName(month: Month): StringResource =
    when (month) {
        Month.JANUARY -> Res.string.calendar_views_mobile_months_january
        Month.FEBRUARY -> Res.string.calendar_views_mobile_months_february
        Month.MARCH -> Res.string.calendar_views_mobile_months_march
        Month.APRIL -> Res.string.calendar_views_mobile_months_april
        Month.MAY -> Res.string.calendar_views_mobile_months_may
        Month.JUNE -> Res.string.calendar_views_mobile_months_june
        Month.JULY -> Res.string.calendar_views_mobile_months_july
        Month.AUGUST -> Res.string.calendar_views_mobile_months_august
        Month.SEPTEMBER -> Res.string.calendar_views_mobile_months_september
        Month.OCTOBER -> Res.string.calendar_views_mobile_months_october
        Month.NOVEMBER -> Res.string.calendar_views_mobile_months_november
        Month.DECEMBER -> Res.string.calendar_views_mobile_months_december
    }

/** "19 Dec 2026", the day's place standing for [day] text such as "14–20". */
@Composable
private fun shortDate(
    day: String,
    date: LocalDate,
): String = stringResource(Res.string.mobile_dates_date, day, stringResource(shortMonthName(date.month)), date.year.toString())

/**
 * The title over a view: "December 2026" for the month and the list, "14–20 Dec 2026" for a week (across two
 * months "30 Nov – 6 Dec 2026"), "Saturday 19 Dec" for a day.
 */
@Composable
fun rangeTitle(
    view: CalendarView,
    date: LocalDate,
    range: ViewRange,
): String =
    when (view) {
        CalendarView.Month, CalendarView.List -> {
            monthTitle(date.year, date.month)
        }

        CalendarView.Day -> {
            stringResource(
                Res.string.mobile_today_date,
                stringResource(weekdayName(date.dayOfWeek)),
                date.day.toString(),
                stringResource(shortMonthName(date.month)),
            )
        }

        CalendarView.Week -> {
            weekTitle(range)
        }
    }

/** A month with its year, as a title: "December 2026". */
@Composable
fun monthTitle(
    year: Int,
    month: Month,
): String =
    stringResource(
        Res.string.calendar_views_mobile_month_title,
        stringResource(standaloneMonthName(month)),
        year.toString(),
    )

@Composable
private fun weekTitle(range: ViewRange): String {
    val (from, to) = range.from to range.to
    return when {
        from.month == to.month -> shortDate("${from.day}–${to.day}", to)
        from.year == to.year -> "${from.day} ${stringResource(shortMonthName(from.month))} – ${shortDate(to.day.toString(), to)}"
        else -> "${shortDate(from.day.toString(), from)} – ${shortDate(to.day.toString(), to)}"
    }
}

/** A day's heading over its items: "Saturday 19 December". */
@Composable
fun dayHeading(date: LocalDate): String =
    stringResource(
        Res.string.mobile_today_date,
        stringResource(weekdayName(date.dayOfWeek)),
        date.day.toString(),
        stringResource(monthName(date.month)),
    )

/** An item's title: a profile birthday's is "Jan's birthday", any other its own. */
@Composable
fun viewEventTitle(event: ViewEvent): String =
    if (event.target is ViewTarget.Profile) stringResource(Res.string.calendar_birthdays_mobile_profile, event.title) else event.title

/** A timed item's times on its own day: "09:30–10:30". */
fun viewEventTimes(event: ViewEvent): String = "${clockText(event.start.time)}–${clockText(event.end.time)}"

/** Who takes part, by their first names, in the order chosen: "Tomek, Ola". */
fun participantNames(
    event: ViewEvent,
    members: Map<String, Member>,
): String = event.participantIds.mapNotNull { members[it]?.displayName?.let(::greetingName) }.joinToString(", ")

/** When a timed item starts on [day]: "09:30"; one that began the day before is on from midnight. */
fun viewEventStart(
    event: ViewEvent,
    day: LocalDate,
): String = clockText(if (event.start.date < day) LocalTime(0, 0) else event.start.time)

/** Who takes part and where: "Ola · Dance studio"; empty when neither is known. */
fun peopleAndPlace(
    event: ViewEvent,
    members: Map<String, Member>,
): String = listOf(participantNames(event, members), event.place).filter(String::isNotBlank).joinToString(" · ")

/**
 * The line under an item's title: an all-day one's "All day", with "Turns 12" on a birthday whose year is
 * known; a timed one's people and place, "Ola · Dance studio", led by [times] when given.
 */
@Composable
fun viewEventDetails(
    event: ViewEvent,
    members: Map<String, Member>,
    times: String? = null,
): String {
    if (event.allDay) {
        val turns = event.turns?.let { pluralStringResource(Res.plurals.calendar_birthdays_turns, it, it) }
        return listOfNotNull(stringResource(Res.string.calendar_all_day), turns).joinToString(" · ")
    }
    return listOfNotNull(times, peopleAndPlace(event, members).ifEmpty { null }).joinToString(" · ")
}
