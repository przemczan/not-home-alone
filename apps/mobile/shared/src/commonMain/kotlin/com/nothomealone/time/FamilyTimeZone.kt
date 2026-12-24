package com.nothomealone.time

import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.datetime.IllegalTimeZoneException
import kotlinx.datetime.TimeZone
import org.koin.core.scope.Scope

/*
 * The device's and the family's time zones, for every module: the calendar's events and Tasks' due dates are the
 * family's wall clock (docs/calendar/spec.md › Time zones, docs/tasks/spec.md). A family zone this phone doesn't
 * know is never fatal: it counts as none.
 */

/** The zone the device's clock is in. */
fun deviceTimeZone(): TimeZone = TimeZone.currentSystemDefault()

/** The family's zone in [session]; null until the session loads, while the family has none, or one unknown here. */
fun familyTimeZoneIn(session: SessionState): TimeZone? = knownTimeZoneOf((session as? SessionState.SignedIn)?.family?.timeZone)

/** The family's [timeZone], an IANA name, or the device's when it is null or unknown. */
fun familyTimeZoneOf(timeZone: String?): TimeZone = knownTimeZoneOf(timeZone) ?: deviceTimeZone()

/** The zone named [timeZone]; null for none or one this phone doesn't know. */
fun knownTimeZoneOf(timeZone: String?): TimeZone? =
    timeZone?.let {
        try {
            TimeZone.of(it)
        } catch (unknown: IllegalTimeZoneException) {
            null
        }
    }

/** The family's zone as the session has it now, the phone's while the family has none: where a form starts. */
fun Scope.familyTimeZoneNow(): TimeZone = familyTimeZoneIn(get<AuthRepository>().session.value) ?: deviceTimeZone()

/** The family's zone as the session has it, following its changes, the phone's while the family has none. */
fun Scope.familyTimeZone(): Flow<TimeZone> =
    get<AuthRepository>().session.map { familyTimeZoneIn(it) ?: deviceTimeZone() }.distinctUntilChanged()
