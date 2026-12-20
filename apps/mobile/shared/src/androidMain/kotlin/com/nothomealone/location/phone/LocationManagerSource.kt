package com.nothomealone.location.phone

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.core.location.LocationListenerCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.location.LocationRequestCompat
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import kotlin.time.Duration
import kotlin.time.Instant

/**
 * The platform's `LocationManager` through `LocationManagerCompat`: the F-Droid build's source, and the
 * Play build's on a phone without Play services (docs/location/decisions/0003-android-collection.md).
 *
 * - **API 31 and newer with the `fused` provider:** it alone, which batches fixes up to the mode's
 *   [ModeRequest.maxDelay].
 * - **Otherwise:** `gps`, with `network` where the phone has it, and `passive` alongside for what other apps
 *   ask for; no batching, so still mode asks for a fresh fix at each interval instead. The listener is an
 *   object with its provider callbacks written out, as OwnTracks' `oss` client found a lambda listener
 *   crashing with `AbstractMethodError` below API 31
 *   (docs/location/research/android-background-location.md#owntracks-android-epl-10); `onStatusChanged`
 *   has its body in [LocationListenerCompat].
 *
 * Without the location permission it gives nothing rather than throwing: [PhoneLocationMonitor] reports
 * the revoked permission. A fix without an accuracy is left out, as a position needs one.
 */
class LocationManagerSource(
    private val context: Context,
) : LocationSource {
    private val manager = context.getSystemService(LocationManager::class.java)
    private val fused =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && LocationManagerCompat.hasProvider(manager, LocationManager.FUSED_PROVIDER)

    override val batches: Boolean = fused

    // Each request is in a try that catches the SecurityException of a missing permission.
    @SuppressLint("MissingPermission")
    override fun updates(request: ModeRequest): Flow<List<LocationFix>> =
        callbackFlow {
            val listener =
                object : LocationListenerCompat {
                    override fun onLocationChanged(location: Location) {
                        location.toLocationFix()?.let { trySend(listOf(it)) }
                    }

                    override fun onLocationChanged(locations: MutableList<Location>) {
                        val fixes = locations.mapNotNull { it.toLocationFix() }
                        if (fixes.isNotEmpty()) trySend(fixes)
                    }

                    override fun onProviderEnabled(provider: String) {}

                    override fun onProviderDisabled(provider: String) {}
                }
            val executor = ContextCompat.getMainExecutor(context)
            try {
                updateProviders().forEach { provider ->
                    LocationManagerCompat.requestLocationUpdates(manager, provider, request.toCompat(), executor, listener)
                }
            } catch (_: SecurityException) {
                // No permission: nothing comes.
            }
            awaitClose { LocationManagerCompat.removeUpdates(manager, listener) }
        }

    // In a try that catches the SecurityException of a missing permission.
    @SuppressLint("MissingPermission")
    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? {
        val provider = freshFixProvider(accuracy) ?: return null
        return withTimeoutOrNull(timeout) {
            suspendCancellableCoroutine { continuation ->
                val signal = CancellationSignal()
                continuation.invokeOnCancellation { signal.cancel() }
                try {
                    LocationManagerCompat.getCurrentLocation(manager, provider, signal, ContextCompat.getMainExecutor(context)) {
                        continuation.resume(it?.toLocationFix())
                    }
                } catch (_: SecurityException) {
                    continuation.resume(null)
                }
            }
        }
    }

    private fun updateProviders(): List<String> =
        if (fused) {
            listOf(LocationManager.FUSED_PROVIDER)
        } else {
            listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
                .filter { LocationManagerCompat.hasProvider(manager, it) }
        }

    /** `fused` where the phone has it; else the first switched-on provider, satellites first for [LocationAccuracy.High]. */
    private fun freshFixProvider(accuracy: LocationAccuracy): String? {
        if (fused) return LocationManager.FUSED_PROVIDER
        val order =
            when (accuracy) {
                LocationAccuracy.High -> listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
                LocationAccuracy.Balanced -> listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER)
            }
        return order.firstOrNull { LocationManagerCompat.hasProvider(manager, it) && manager.isProviderEnabled(it) }
    }
}

private fun ModeRequest.toCompat(): LocationRequestCompat =
    LocationRequestCompat
        .Builder(interval.inWholeMilliseconds)
        .setQuality(
            when (accuracy) {
                LocationAccuracy.High -> LocationRequestCompat.QUALITY_HIGH_ACCURACY
                LocationAccuracy.Balanced -> LocationRequestCompat.QUALITY_BALANCED_POWER_ACCURACY
            },
        ).setMinUpdateDistanceMeters(minDistanceM.toFloat())
        .setMaxUpdateDelayMillis(maxDelay.inWholeMilliseconds)
        .build()

/** The fix [Location] holds; null without an accuracy, which a position needs. */
fun Location.toLocationFix(): LocationFix? =
    if (hasAccuracy()) {
        LocationFix(latitude, longitude, accuracy.toDouble(), Instant.fromEpochMilliseconds(time))
    } else {
        null
    }
