package com.nothomealone.location.sharing

import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.plus
import kotlinx.datetime.toInstant
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Duration.Companion.hours
import kotlin.time.Instant

/** How long a pause lasts: an hour, or until a time the member sets. */
enum class PauseLength { Hour, UntilTime }

/** How long "Share for a while" lasts: an hour, until a time, or until the member ends it. */
enum class ShareLength { Hour, UntilTime, UntilStopped }

/** The end of a pause of [length] from [now], at [time] on the phone's clock for [PauseLength.UntilTime]. */
fun pauseEnd(
    length: PauseLength,
    time: LocalTime,
    now: Instant,
    timeZone: TimeZone,
): Instant =
    when (length) {
        PauseLength.Hour -> now + 1.hours
        PauseLength.UntilTime -> nextTimeOfDay(time, now, timeZone)
    }

/** The end of a temporary share of [length] from [now]; null until the member ends it. */
fun shareEnd(
    length: ShareLength,
    time: LocalTime,
    now: Instant,
    timeZone: TimeZone,
): Instant? =
    when (length) {
        ShareLength.Hour -> now + 1.hours
        ShareLength.UntilTime -> nextTimeOfDay(time, now, timeZone)
        ShareLength.UntilStopped -> null
    }

/**
 * The next moment at [time] on the phone's clock: today, or tomorrow once it has passed, so "Until 08:00" picked
 * in the evening means the next morning, as on the web.
 */
fun nextTimeOfDay(
    time: LocalTime,
    now: Instant,
    timeZone: TimeZone,
): Instant {
    val today = now.toLocalDateTime(timeZone).date
    val moment = LocalDateTime(today, time).toInstant(timeZone)
    return if (moment > now) moment else LocalDateTime(today.plus(1, DateTimeUnit.DAY), time).toInstant(timeZone)
}

/**
 * The time a pause offers beside an hour: 18:00, for the day, or 08:00, for the night, whichever comes first at least an
 * hour from [now].
 */
fun pausePreset(
    now: Instant,
    timeZone: TimeZone,
): LocalTime = PausePresets.minBy { nextTimeOfDay(it, now + 1.hours, timeZone) }

private val PausePresets = listOf(LocalTime(8, 0), LocalTime(18, 0))

/** The time "Until a time" starts at: the first whole hour at least an hour from [now], as on the web. */
fun defaultUntilTime(
    now: Instant,
    timeZone: TimeZone,
): LocalTime {
    val inAnHour = (now + 1.hours).toLocalDateTime(timeZone).time
    val wholeHour = inAnHour.minute == 0 && inAnHour.second == 0 && inAnHour.nanosecond == 0
    return LocalTime(if (wholeHour) inAnHour.hour else (inAnHour.hour + 1) % HOURS_A_DAY, 0)
}

private const val HOURS_A_DAY = 24
