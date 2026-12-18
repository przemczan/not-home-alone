package com.nothomealone.time

import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flow
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.atStartOfDayIn
import kotlinx.datetime.plus
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/** Today in [zone], by [clock], again each midnight: the calendar's today, Today's cards and due dates move on with it. */
fun todayIn(
    zone: TimeZone,
    clock: Clock,
): Flow<LocalDate> =
    flow {
        while (true) {
            val now = clock.now()
            emit(now.toLocalDateTime(zone).date)
            delay(nextRollOver(now, zone) - now)
        }
    }.distinctUntilChanged()

/** When today next moves on: the next midnight in [zone] after [now], or the day's first moment. */
fun nextRollOver(
    now: Instant,
    zone: TimeZone,
): Instant =
    now
        .toLocalDateTime(zone)
        .date
        .plus(1, DateTimeUnit.DAY)
        .atStartOfDayIn(zone)

/** Now by [clock], again at each whole minute, as the web's use-now.ts: the calendar's now line moves with it. */
fun nowEachMinute(clock: Clock): Flow<Instant> =
    flow {
        while (true) {
            val now = clock.now()
            emit(now)
            delay(nextMinute(now) - now)
        }
    }

/** The next whole minute after [now]; at a whole minute, the one after it. */
fun nextMinute(now: Instant): Instant {
    val minute = 1.minutes.inWholeMilliseconds
    return Instant.fromEpochMilliseconds(now.toEpochMilliseconds().floorDiv(minute) * minute + minute)
}
