package com.nothomealone.location.phone

import com.nothomealone.di.AppScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * The location service's place on iOS, which has none (docs/mobile-app/decisions/0038): it runs one [SharingSession]
 * at a time inside the app, and keeps [wakeUps] on so iOS lets the session go on in the background.
 */
internal class IosLocationService(
    private val wakeUps: SharingWakeUps,
    scope: AppScope,
    private val newSession: () -> SharingSession,
) : LocationServiceControl {
    private val wanted = MutableStateFlow(false)
    private val isRunning = MutableStateFlow(false)
    override val running: StateFlow<Boolean> = isRunning.asStateFlow()

    init {
        // A run ends before the next begins.
        scope.launch { wanted.collectLatest { if (it) share() } }
    }

    override fun start() {
        wanted.value = true
    }

    // Only a push asks for it, and iOS gets none.
    override fun startToLocate(): ServiceStart = ServiceStart.Refused("iOS has no push to locate the phone by")

    override fun stop() {
        wanted.value = false
    }

    private suspend fun share() {
        wakeUps.keepOn(WakeUpReason.Service)
        isRunning.value = true
        try {
            newSession().run()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failed: Exception) {
            logLocation("sharing failed: $failed")
        } finally {
            wakeUps.letGo(WakeUpReason.Service)
            isRunning.value = false
        }
        wanted.value = false
    }
}
