package com.nothomealone.settings

import androidx.compose.runtime.Composable
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_day_at_time
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_moments_today
import com.nothomealone.resources.common_moments_yesterday
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_backups_mobile_last_night
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.today.weekdayName
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** Before this hour, what happened today happened last night. */
private const val NIGHT_ENDS = 6

/** Whether [instant] was in the night before this morning, as the daily backup is. */
internal fun wasLastNight(
    instant: Instant,
    clock: PhoneClock,
): Boolean = instant.toLocalDateTime(clock.zone).let { it.date == clock.today && it.hour < NIGHT_ENDS }

/** A day as a row's title: "Last night", "Today", "Yesterday" or "Monday 21 December", with the year when it isn't this one. */
@Composable
internal fun dayTitle(
    instant: Instant,
    clock: PhoneClock,
): String {
    val date = instant.toLocalDateTime(clock.zone).date
    return when {
        wasLastNight(instant, clock) -> {
            stringResource(Res.string.common_settings_backups_mobile_last_night)
        }

        date == clock.today -> {
            stringResource(Res.string.common_moments_today)
        }

        date.daysUntil(clock.today) == 1 -> {
            stringResource(Res.string.common_moments_yesterday)
        }

        date.year != clock.today.year -> {
            dayText(instant, clock)
        }

        else -> {
            stringResource(
                Res.string.mobile_today_date,
                stringResource(weekdayName(date.dayOfWeek)),
                date.day.toString(),
                stringResource(monthName(date.month)),
            )
        }
    }
}

/** A moment within a sentence: "today at 09:12", "2 November at 21:14". */
@Composable
internal fun momentText(
    instant: Instant,
    clock: PhoneClock,
): String = stringResource(Res.string.accounts_settings_mobile_day_at_time, usedDayText(instant, clock), clockTime(instant, clock.zone))

/** A change that didn't work for no reason the screen knows: the server refused, or couldn't be reached. */
internal fun failureText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
