package com.nothomealone.documents.data

import com.nothomealone.data.cache.LoadState
import com.nothomealone.profile.Profile
import com.nothomealone.time.knownTimeZoneOf
import com.nothomealone.time.todayIn
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/** The member's own time zone, else the family's. */
fun memberZone(
    profile: Flow<LoadState<Profile>>,
    familyZone: Flow<TimeZone>,
): Flow<TimeZone> =
    combine(profile, familyZone) { loaded, family ->
        knownTimeZoneOf((loaded as? LoadState.Content)?.data?.timeZone) ?: family
    }.distinctUntilChanged()

/**
 * Today in the member's own time zone, else the family's, again at each midnight there: as the server counts what
 * expires soon and when a reminder is due (docs/documents/spec.md, Expiring soon and expired).
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun memberToday(
    profile: Flow<LoadState<Profile>>,
    familyZone: Flow<TimeZone>,
    clock: Clock,
): Flow<LocalDate> = memberZone(profile, familyZone).flatMapLatest { todayIn(it, clock) }
