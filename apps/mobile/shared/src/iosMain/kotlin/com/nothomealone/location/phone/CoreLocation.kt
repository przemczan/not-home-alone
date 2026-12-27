package com.nothomealone.location.phone

import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.useContents
import platform.CoreLocation.CLAccuracyAuthorization
import platform.CoreLocation.CLAuthorizationStatus
import platform.CoreLocation.CLLocation
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.kCLAuthorizationStatusAuthorizedAlways
import platform.CoreLocation.kCLAuthorizationStatusAuthorizedWhenInUse
import platform.Foundation.timeIntervalSince1970
import platform.UIKit.UIApplication
import platform.UIKit.UIBackgroundRefreshStatus
import kotlin.time.Instant

/** The locations Core Location delivered, as fixes, without those it can't place and those it kept from before [now]. */
@OptIn(ExperimentalForeignApi::class)
internal fun fixesOf(
    locations: List<*>,
    now: Instant,
): List<LocationFix> =
    locations
        .filterIsInstance<CLLocation>()
        // A negative accuracy says the coordinate is not valid.
        .filter { it.horizontalAccuracy >= 0 }
        .map { location ->
            location.coordinate.useContents {
                LocationFix(
                    latitude = latitude,
                    longitude = longitude,
                    accuracyM = location.horizontalAccuracy,
                    recordedAt = Instant.fromEpochMilliseconds((location.timestamp.timeIntervalSince1970 * MILLIS_PER_SECOND).toLong()),
                )
            }
        }.filter { now - it.recordedAt <= LocationTuning.staleAfter }

/** Whether the member chose Always: location with the app closed. */
internal val CLLocationManager.allowsAlways: Boolean
    get() = authorizationStatus == kCLAuthorizationStatusAuthorizedAlways

/** Whether the member lets the app know the exact spot, rather than the area. */
internal val CLLocationManager.allowsPrecise: Boolean
    get() = accuracyAuthorization == CLAccuracyAuthorization.CLAccuracyAuthorizationFullAccuracy

/** Whether Background App Refresh is on, without which iOS doesn't start the app again. Main thread only. */
internal fun allowsBackgroundRefresh(): Boolean =
    UIApplication.sharedApplication.backgroundRefreshStatus == UIBackgroundRefreshStatus.UIBackgroundRefreshStatusAvailable

internal fun allowsLocation(status: CLAuthorizationStatus): Boolean =
    status == kCLAuthorizationStatusAuthorizedAlways || status == kCLAuthorizationStatusAuthorizedWhenInUse

private const val MILLIS_PER_SECOND = 1000
