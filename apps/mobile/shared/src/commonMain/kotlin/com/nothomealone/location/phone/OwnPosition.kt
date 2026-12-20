package com.nothomealone.location.phone

import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.onStart

/**
 * The phone's own position, for your dot on the open map (design 1.5): the newest fix of [source] while the app may
 * read location ([phoneLocation]), null while it may not or before the first fix. Collecting starts the updates and
 * cancelling stops them; the fixes stay on the phone, never queued nor sent.
 */
@OptIn(ExperimentalCoroutinesApi::class)
fun ownPosition(
    source: LocationSource,
    phoneLocation: PhoneLocationMonitor,
): Flow<LocationFix?> =
    phoneLocation.state.flatMapLatest { state ->
        if (state == PhoneLocationState.Ok) {
            source
                .updates(LocationTuning.ownDot)
                .mapNotNull { it.lastOrNull() }
                .onStart<LocationFix?> { emit(null) }
        } else {
            flowOf(null)
        }
    }
