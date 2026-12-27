package com.nothomealone.location.phone

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.di.AppScope
import kotlinx.coroutines.launch
import org.koin.core.component.KoinComponent
import org.koin.core.component.inject

/**
 * Starts sharing from a broadcast, with the app closed too, when the member granted background location and
 * someone is signed in. Whether they may share is the server's to say: the session checks before it sends
 * anything, and stops on a shared device or with sharing off or paused. Android refuses the start from the
 * background on Android 12 and newer unless an exemption applies; the service control logs it.
 */
abstract class SharingStartReceiver :
    BroadcastReceiver(),
    KoinComponent {
    private val auth: AuthRepository by inject()
    private val service: LocationServiceControl by inject()
    private val recheck: SharingRecheck by inject()
    private val scope: AppScope by inject()

    /** Whether [intent] is one this receiver starts sharing for. */
    protected abstract fun startsFor(intent: Intent): Boolean

    final override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (!startsFor(intent) || !context.hasBackgroundLocationPermission()) return
        val pending = goAsync()
        scope.launch {
            try {
                // A new process: the kept session isn't read yet.
                if (auth.session.value == SessionState.Starting) auth.restore()
                if (auth.session.value is SessionState.SignedIn) {
                    service.start()
                    // One that ran on for own reminders finds that sharing is on again.
                    recheck.ask()
                }
            } catch (unreadable: Exception) {
                // The kept session couldn't be read: the member opens the app to share again.
                Log.w(LOCATION_LOG_TAG, "sharing not started from ${intent.action}", unreadable)
            } finally {
                pending.finish()
            }
        }
    }
}

/**
 * Starts sharing again after the phone boots or the app updates (docs/location/android.md#the-location-service).
 * Android lets a foreground service start from both broadcasts.
 */
class LocationBootReceiver : SharingStartReceiver() {
    override fun startsFor(intent: Intent): Boolean = intent.action in ACTIONS

    private companion object {
        val ACTIONS = setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)
    }
}

/**
 * Starts sharing again when the member's pause ends, as [AndroidPauseEndAlarm] wakes the app then
 * (docs/location/android.md#the-location-service). On Android 12 and newer Android lets the service start from
 * it only with battery optimisation off for the app (step 3 of the setup); otherwise sharing starts again when
 * the app next opens.
 */
class PauseEndReceiver : SharingStartReceiver() {
    override fun startsFor(intent: Intent): Boolean = intent.action == ACTION

    internal companion object {
        /** The alarm's own action, so nothing else is taken for it. */
        const val ACTION = "com.nothomealone.location.PAUSE_END"
    }
}
