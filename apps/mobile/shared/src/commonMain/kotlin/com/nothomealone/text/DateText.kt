package com.nothomealone.text

import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_dates_date
import com.nothomealone.resources.mobile_dates_date_with_weekday
import com.nothomealone.resources.mobile_dates_months_short_april
import com.nothomealone.resources.mobile_dates_months_short_august
import com.nothomealone.resources.mobile_dates_months_short_december
import com.nothomealone.resources.mobile_dates_months_short_february
import com.nothomealone.resources.mobile_dates_months_short_january
import com.nothomealone.resources.mobile_dates_months_short_july
import com.nothomealone.resources.mobile_dates_months_short_june
import com.nothomealone.resources.mobile_dates_months_short_march
import com.nothomealone.resources.mobile_dates_months_short_may
import com.nothomealone.resources.mobile_dates_months_short_november
import com.nothomealone.resources.mobile_dates_months_short_october
import com.nothomealone.resources.mobile_dates_months_short_september
import kotlinx.datetime.LocalDate
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource

/** [date] as "31 Dec 2026", or "31 gru 2026" in Polish: the web's medium date style. */
fun dateText(date: LocalDate): ResourceText =
    ResourceText.Single(
        Res.string.mobile_dates_date,
        listOf(ResourceText.Plain(date.day.toString()), monthText(date.month), ResourceText.Plain(date.year.toString())),
    )

/** [date] with its weekday, as a date field shows it: "Thu 17 Dec 2026". */
fun weekdayDateText(date: LocalDate): ResourceText =
    ResourceText.Single(
        Res.string.mobile_dates_date_with_weekday,
        listOf(
            ResourceText.Single(shortWeekday(date.dayOfWeek)),
            ResourceText.Plain(date.day.toString()),
            monthText(date.month),
            ResourceText.Plain(date.year.toString()),
        ),
    )

private fun monthText(month: Month): ResourceText = ResourceText.Single(shortMonthName(month))

/** The month's short name as it stands after a day, as "Dec". */
internal fun shortMonthName(month: Month): StringResource =
    when (month) {
        Month.JANUARY -> Res.string.mobile_dates_months_short_january
        Month.FEBRUARY -> Res.string.mobile_dates_months_short_february
        Month.MARCH -> Res.string.mobile_dates_months_short_march
        Month.APRIL -> Res.string.mobile_dates_months_short_april
        Month.MAY -> Res.string.mobile_dates_months_short_may
        Month.JUNE -> Res.string.mobile_dates_months_short_june
        Month.JULY -> Res.string.mobile_dates_months_short_july
        Month.AUGUST -> Res.string.mobile_dates_months_short_august
        Month.SEPTEMBER -> Res.string.mobile_dates_months_short_september
        Month.OCTOBER -> Res.string.mobile_dates_months_short_october
        Month.NOVEMBER -> Res.string.mobile_dates_months_short_november
        Month.DECEMBER -> Res.string.mobile_dates_months_short_december
    }
