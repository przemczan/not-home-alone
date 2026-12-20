package com.nothomealone.location.phone

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlin.time.Duration

/** The desktop JVM has no location, for the tests: no fixes come. */
object JvmLocationSource : LocationSource {
    override val batches = true

    override fun updates(request: ModeRequest): Flow<List<LocationFix>> = emptyFlow()

    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? = null
}

/** The desktop JVM's location setting, for the tests: on and allowed until a test says otherwise. */
class JvmPhoneLocationMonitor : PhoneLocationMonitor {
    override val state = MutableStateFlow(PhoneLocationState.Ok)
}

/** The desktop JVM's location service, for the tests: it only says whether it was started. */
class JvmLocationServiceControl : LocationServiceControl {
    override val running = MutableStateFlow(false)

    override fun start() {
        running.value = true
    }

    override fun startToLocate(): ServiceStart {
        if (running.value) return ServiceStart.AlreadyRunning
        running.value = true
        return ServiceStart.Started
    }

    override fun stop() {
        running.value = false
    }
}
