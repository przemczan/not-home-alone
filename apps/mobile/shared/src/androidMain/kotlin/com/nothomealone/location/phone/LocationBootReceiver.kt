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
 * Starts sharing again after the phone boots or the app updates (docs/location/android.md#the-location-service),
 * when the member granted background location and someone is signed in. Whether they may share is the
 * server's to say: the session checks before it sends anything, and stops on a shared device or with
 * sharing off. Android lets a foreground
 * service start from both broadcasts.
 */
class LocationBootReceiver :
    BroadcastReceiver(),
    KoinComponent {
    private val auth: AuthRepository by inject()
    private val service: LocationServiceControl by inject()
    private val scope: AppScope by inject()

    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (intent.action !in ACTIONS || !context.hasBackgroundLocationPermission()) return
        val pending = goAsync()
        scope.launch {
            try {
                // A new process: the kept session isn't read yet.
                if (auth.session.value == SessionState.Starting) auth.restore()
                if (auth.session.value is SessionState.SignedIn) service.start()
            } catch (unreadable: Exception) {
                // The kept session couldn't be read: the member opens the app to share again.
                Log.w(LOCATION_LOG_TAG, "sharing not started after boot", unreadable)
            } finally {
                pending.finish()
            }
        }
    }

    private companion object {
        val ACTIONS = setOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED)
    }
}
