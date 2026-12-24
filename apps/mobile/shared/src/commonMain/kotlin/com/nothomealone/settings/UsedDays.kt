package com.nothomealone.settings

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_moments_today
import com.nothomealone.resources.common_moments_yesterday
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.today.monthName
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** A day as "12 December", with the year when it isn't this one. */
@Composable
internal fun dayText(
    instant: Instant,
    clock: PhoneClock,
): String {
    val date = instant.toLocalDateTime(clock.zone).date
    val month = stringResource(monthName(date.month))
    return if (date.year == clock.today.year) {
        stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), month)
    } else {
        stringResource(Res.string.mobile_newer_app_date, date.day.toString(), month, date.year.toString())
    }
}

/** The day something was last used, as it reads after "Used": "today", "yesterday", or a [dayText]. */
@Composable
internal fun usedDayText(
    instant: Instant,
    clock: PhoneClock,
): String =
    when (instant.toLocalDateTime(clock.zone).date.daysUntil(clock.today)) {
        0 -> stringResource(Res.string.common_moments_today).lowercase()
        1 -> stringResource(Res.string.common_moments_yesterday).lowercase()
        else -> dayText(instant, clock)
    }
