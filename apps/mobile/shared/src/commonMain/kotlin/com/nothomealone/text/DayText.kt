package com.nothomealone.text

import androidx.compose.runtime.Composable
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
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
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.today.monthName
import com.nothomealone.today.weekdayName
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/*
 * Days and months in composition, in the app's language, as the calendar and the pickers write them.
 */

/** The month's name standing alone, as a title: "December", "Grudzień". */
internal fun standaloneMonthName(month: Month): StringResource =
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

/** A day in a few letters: "Sat 26". */
@Composable
fun shortDay(date: LocalDate): String = "${stringResource(shortWeekday(date.dayOfWeek))} ${date.day}"

/** A day on its own, with no month near it: "Sat 26 Dec", and its year when that isn't [today]'s. */
@Composable
fun shortDayAndMonth(
    date: LocalDate,
    today: LocalDate,
): String {
    val month = stringResource(shortMonthName(date.month))
    return shortDay(date) + " " + if (date.year == today.year) month else "$month ${date.year}"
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

/** A day's heading over its items: "Saturday 19 December". */
@Composable
fun dayHeading(date: LocalDate): String =
    stringResource(
        Res.string.mobile_today_date,
        stringResource(weekdayName(date.dayOfWeek)),
        date.day.toString(),
        stringResource(monthName(date.month)),
    )

/** A past day over a list's rows: "Today", "Sunday 20 December", or with its year when that isn't [today]'s. */
@Composable
internal fun pastDayTitle(
    day: LocalDate,
    today: LocalDate?,
): String =
    when {
        day == today -> stringResource(Res.string.common_nav_today)
        today != null && day.year != today.year -> weekdayDateText(day).resolve()
        else -> dayHeading(day)
    }
