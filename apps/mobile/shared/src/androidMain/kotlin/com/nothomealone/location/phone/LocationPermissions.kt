package com.nothomealone.location.phone

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

/** Whether the member granted location, precise or approximate: either lets the app share what it gets (location 0003). */
fun Context.hasLocationPermission(): Boolean =
    granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION)

/**
 * Whether the app may take positions with no screen of its own open: background location from Android 10,
 * the location grant itself on Android 8 and 9, which have no such step (docs/location/android.md#permissions-in-steps).
 * Starting the service at boot needs it.
 */
fun Context.hasBackgroundLocationPermission(): Boolean =
    hasLocationPermission() &&
        (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION))

internal fun Context.granted(permission: String): Boolean =
    ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
