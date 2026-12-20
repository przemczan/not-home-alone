package com.nothomealone.location.phone

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Starts and stops [LocationService]. Android refuses a foreground service started from the background on
 * Android 12 and newer unless an exemption applies (a boot, the app on screen), and a `location` one without
 * the location permission on Android 14 and newer; the app then simply doesn't share until it can start it,
 * rather than crashing (docs/location/android.md#the-location-service).
 */
class AndroidLocationServiceControl(
    private val context: Context,
) : LocationServiceControl {
    private val runningNow = MutableStateFlow(false)
    override val running: StateFlow<Boolean> = runningNow.asStateFlow()

    override fun start() {
        if (runningNow.value || !context.hasLocationPermission()) return
        try {
            ContextCompat.startForegroundService(context, Intent(context, LocationService::class.java))
        } catch (refused: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException, an IllegalStateException, on Android 12 and newer.
            Log.w(LOCATION_LOG_TAG, "the location service may not start now", refused)
        } catch (refused: SecurityException) {
            Log.w(LOCATION_LOG_TAG, "the location service may not start now", refused)
        }
    }

    override fun stop() {
        context.stopService(Intent(context, LocationService::class.java))
    }

    /** The service tells when it is created and destroyed. */
    internal fun serviceRunning(running: Boolean) {
        runningNow.value = running
    }
}
