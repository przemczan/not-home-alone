package com.nothomealone.today

import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_today_greeting_afternoon
import com.nothomealone.resources.mobile_today_greeting_evening
import com.nothomealone.resources.mobile_today_greeting_morning
import com.nothomealone.resources.mobile_today_greeting_short_afternoon
import com.nothomealone.resources.mobile_today_greeting_short_evening
import com.nothomealone.resources.mobile_today_greeting_short_morning
import com.nothomealone.resources.mobile_today_months_april
import com.nothomealone.resources.mobile_today_months_august
import com.nothomealone.resources.mobile_today_months_december
import com.nothomealone.resources.mobile_today_months_february
import com.nothomealone.resources.mobile_today_months_january
import com.nothomealone.resources.mobile_today_months_july
import com.nothomealone.resources.mobile_today_months_june
import com.nothomealone.resources.mobile_today_months_march
import com.nothomealone.resources.mobile_today_months_may
import com.nothomealone.resources.mobile_today_months_november
import com.nothomealone.resources.mobile_today_months_october
import com.nothomealone.resources.mobile_today_months_september
import com.nothomealone.resources.mobile_today_weekdays_friday
import com.nothomealone.resources.mobile_today_weekdays_monday
import com.nothomealone.resources.mobile_today_weekdays_saturday
import com.nothomealone.resources.mobile_today_weekdays_sunday
import com.nothomealone.resources.mobile_today_weekdays_thursday
import com.nothomealone.resources.mobile_today_weekdays_tuesday
import com.nothomealone.resources.mobile_today_weekdays_wednesday
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalTime
import kotlinx.datetime.Month
import org.jetbrains.compose.resources.StringResource

/** Today's greeting by the time of day. */
enum class Greeting(
    /** "Good morning, {{name}}" and the like. */
    val text: StringResource,
    /** The same without the name, for large text. */
    val short: StringResource,
) {
    Morning(Res.string.mobile_today_greeting_morning, Res.string.mobile_today_greeting_short_morning),
    Afternoon(Res.string.mobile_today_greeting_afternoon, Res.string.mobile_today_greeting_short_afternoon),
    Evening(Res.string.mobile_today_greeting_evening, Res.string.mobile_today_greeting_short_evening),
}

/** Morning from 05:00, afternoon from 12:00, evening from 18:00 until 05:00. */
fun greetingAt(time: LocalTime): Greeting =
    when (time.hour) {
        in MORNING_STARTS until AFTERNOON_STARTS -> Greeting.Morning
        in AFTERNOON_STARTS until EVENING_STARTS -> Greeting.Afternoon
        else -> Greeting.Evening
    }

/** The name the greeting uses: the first word of [displayName], as "Anna" of "Anna Nowak". */
fun greetingName(displayName: String): String = displayName.trim().substringBefore(' ')

internal fun weekdayName(day: DayOfWeek): StringResource =
    when (day) {
        DayOfWeek.MONDAY -> Res.string.mobile_today_weekdays_monday
        DayOfWeek.TUESDAY -> Res.string.mobile_today_weekdays_tuesday
        DayOfWeek.WEDNESDAY -> Res.string.mobile_today_weekdays_wednesday
        DayOfWeek.THURSDAY -> Res.string.mobile_today_weekdays_thursday
        DayOfWeek.FRIDAY -> Res.string.mobile_today_weekdays_friday
        DayOfWeek.SATURDAY -> Res.string.mobile_today_weekdays_saturday
        DayOfWeek.SUNDAY -> Res.string.mobile_today_weekdays_sunday
    }

/** The month's name as it stands after a day, as "grudnia" in Polish. */
internal fun monthName(month: Month): StringResource =
    when (month) {
        Month.JANUARY -> Res.string.mobile_today_months_january
        Month.FEBRUARY -> Res.string.mobile_today_months_february
        Month.MARCH -> Res.string.mobile_today_months_march
        Month.APRIL -> Res.string.mobile_today_months_april
        Month.MAY -> Res.string.mobile_today_months_may
        Month.JUNE -> Res.string.mobile_today_months_june
        Month.JULY -> Res.string.mobile_today_months_july
        Month.AUGUST -> Res.string.mobile_today_months_august
        Month.SEPTEMBER -> Res.string.mobile_today_months_september
        Month.OCTOBER -> Res.string.mobile_today_months_october
        Month.NOVEMBER -> Res.string.mobile_today_months_november
        Month.DECEMBER -> Res.string.mobile_today_months_december
    }

private const val MORNING_STARTS = 5
private const val AFTERNOON_STARTS = 12
private const val EVENING_STARTS = 18
