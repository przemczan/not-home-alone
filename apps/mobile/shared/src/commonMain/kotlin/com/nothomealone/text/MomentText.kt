package com.nothomealone.text

import androidx.compose.runtime.Composable
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.ui.components.clockText
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * When something happened, short enough for a row's line, in [zone]: the time [today], the weekday with it in the last
 * week, "Mon 19:10", else the day. While today isn't known the time stands alone.
 */
@Composable
internal fun shortMomentText(
    moment: Instant,
    zone: TimeZone,
    today: LocalDate?,
): String {
    val at = moment.toLocalDateTime(zone)
    val day = today ?: at.date
    val time = clockText(at.time)
    return when (at.date.daysUntil(day)) {
        0 -> time
        in 1..<WEEK_DAYS -> "${stringResource(shortWeekday(at.date.dayOfWeek))} $time"
        else -> shortDayAndMonth(at.date, day)
    }
}

private const val WEEK_DAYS = 7
