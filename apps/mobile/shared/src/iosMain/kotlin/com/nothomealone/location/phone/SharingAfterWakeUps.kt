package com.nothomealone.location.phone

import com.nothomealone.di.AppScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.UIKit.UIApplication
import platform.UIKit.UIApplicationProtectedDataDidBecomeAvailable
import kotlin.concurrent.Volatile
import kotlin.time.Duration.Companion.seconds

/** Goes on sharing each time iOS wakes the app or starts it again, for the app's whole life. */
internal class SharingAfterWakeUps(
    private val resumption: SharingResumption,
    private val wakeUps: SharingWakeUps,
    private val pauseEnd: IosPauseEndAlarm,
    private val service: LocationServiceControl,
    private val backgroundTime: BackgroundTime,
    private val scope: AppScope,
) {
    /** The kept session couldn't be read at the last try, as before the phone's first unlock after a restart. */
    @Volatile
    private var sessionUnread = false

    /** Main thread only, once as the app starts. */
    fun follow() {
        val goesOn = mayGoOn()
        if (goesOn) {
            backgroundTime.ask()
            wakeUps.keepOn(WakeUpReason.Launch)
        }
        pauseEnd.keepWaiting()
        scope.launch {
            merge(wakeUps.woken, unlocks().filter { sessionUnread })
                .onStart { if (goesOn) emit(Unit) }
                .conflate()
                .collect { resume() }
        }
    }

    /**
     * Whether sharing may have to go on from before the app last ended. iOS doesn't tell an app with scenes that it
     * started it for a location, so the app's own record says it. On a locked phone, where that may not be readable yet,
     * only iOS starts the app.
     */
    private fun mayGoOn(): Boolean = wakeUps.wereOn || !UIApplication.sharedApplication.protectedDataAvailable

    private suspend fun resume() {
        val resumed =
            try {
                resumption.resume()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (unreadable: Exception) {
                // Tried again at the phone's next unlock or the next wake-up.
                sessionUnread = true
                logLocation("the kept session couldn't be read: $unreadable")
                return
            }
        sessionUnread = false
        if (resumed == Resumed.Running) {
            // The service keeps the wake-ups on itself before the others let go of them.
            withTimeoutOrNull(START_WAIT) { service.running.first { it } }
            pauseEnd.cancelIfPassed()
        }
        wakeUps.letGo(WakeUpReason.Launch)
    }

    private fun unlocks(): Flow<Unit> =
        callbackFlow {
            val observer =
                NSNotificationCenter.defaultCenter.addObserverForName(
                    UIApplicationProtectedDataDidBecomeAvailable,
                    `object` = null,
                    queue = NSOperationQueue.mainQueue,
                ) { trySend(Unit) }
            awaitClose { NSNotificationCenter.defaultCenter.removeObserver(observer) }
        }

    private companion object {
        val START_WAIT = 5.seconds
    }
}
