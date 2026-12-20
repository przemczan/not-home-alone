package com.nothomealone.location

import android.annotation.SuppressLint
import android.content.Context
import android.os.Looper
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.tasks.CancellationTokenSource
import com.nothomealone.location.phone.LocationAccuracy
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.ModeRequest
import com.nothomealone.location.phone.toLocationFix
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import kotlin.time.Duration

/**
 * Play services' fused provider, the Play build's source (docs/location/decisions/0003-android-collection.md):
 * it batches fixes up to the mode's [ModeRequest.maxDelay] on every Android version. The flavor module uses
 * it only on a phone with Play services. Without the location permission it gives nothing rather than
 * throwing, as the platform's source does.
 */
class FusedLocationSource(
    context: Context,
) : LocationSource {
    private val client = LocationServices.getFusedLocationProviderClient(context)

    override val batches = true

    // Each request is in a try that catches the SecurityException of a missing permission.
    @SuppressLint("MissingPermission")
    override fun updates(request: ModeRequest): Flow<List<LocationFix>> =
        callbackFlow {
            val callback =
                object : LocationCallback() {
                    override fun onLocationResult(result: LocationResult) {
                        val fixes = result.locations.mapNotNull { it.toLocationFix() }
                        if (fixes.isNotEmpty()) trySend(fixes)
                    }
                }
            val locationRequest =
                LocationRequest
                    .Builder(request.accuracy.priority(), request.interval.inWholeMilliseconds)
                    .setMinUpdateDistanceMeters(request.minDistanceM.toFloat())
                    .setMaxUpdateDelayMillis(request.maxDelay.inWholeMilliseconds)
                    .build()
            try {
                client.requestLocationUpdates(locationRequest, callback, Looper.getMainLooper())
            } catch (_: SecurityException) {
                // No permission: nothing comes.
            }
            awaitClose { client.removeLocationUpdates(callback) }
        }

    // In a try that catches the SecurityException of a missing permission.
    @SuppressLint("MissingPermission")
    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? =
        withTimeoutOrNull(timeout) {
            suspendCancellableCoroutine { continuation ->
                val cancellation = CancellationTokenSource()
                continuation.invokeOnCancellation { cancellation.cancel() }
                try {
                    client
                        .getCurrentLocation(accuracy.priority(), cancellation.token)
                        .addOnCompleteListener { task ->
                            continuation.resume(if (task.isSuccessful) task.result?.toLocationFix() else null)
                        }
                } catch (_: SecurityException) {
                    continuation.resume(null)
                }
            }
        }
}

private fun LocationAccuracy.priority(): Int =
    when (this) {
        LocationAccuracy.High -> Priority.PRIORITY_HIGH_ACCURACY
        LocationAccuracy.Balanced -> Priority.PRIORITY_BALANCED_POWER_ACCURACY
    }
