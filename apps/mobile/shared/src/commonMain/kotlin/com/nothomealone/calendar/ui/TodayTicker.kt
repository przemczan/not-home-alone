package com.nothomealone.calendar.ui

import com.nothomealone.calendar.view.dayIn
import com.nothomealone.calendar.view.nextRollOver
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/** Today in [zone], by [clock], again each midnight: the calendar's today and the Today card move on with it. */
fun todayIn(
    zone: TimeZone,
    clock: Clock,
): Flow<LocalDate> =
    flow {
        while (true) {
            val now = clock.now()
            emit(dayIn(now, zone))
            delay(nextRollOver(now, zone) - now)
        }
    }.distinctUntilChanged()
