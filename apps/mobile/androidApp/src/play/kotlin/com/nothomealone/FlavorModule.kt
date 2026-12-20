package com.nothomealone

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.nothomealone.auth.GooglePhoneAccountSignIn
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.location.ActivityTransitionDetector
import com.nothomealone.location.AnyMovementDetector
import com.nothomealone.location.FusedLocationSource
import com.nothomealone.location.phone.LocationManagerSource
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.SignificantMotionDetector
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What only the Play build has (docs/mobile-app/decisions/0011): the phone's Google account picker, and
 * for location the fused provider and activity transitions (docs/location/decisions/0003). They replace
 * the platform module's, as initKoin loads this module last. A phone without Play services takes positions
 * through the platform's `LocationManager`, as the F-Droid build does.
 */
val flavorModule: Module =
    module {
        single<PhoneAccountSignIn> { GooglePhoneAccountSignIn(get(), BuildConfig.GOOGLE_SERVER_CLIENT_ID) }
        single<LocationSource> {
            val context = get<Context>()
            val playServices = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
            if (playServices == ConnectionResult.SUCCESS) FusedLocationSource(context) else LocationManagerSource(context)
        }
        single<MovementDetector> { AnyMovementDetector(ActivityTransitionDetector(get()), SignificantMotionDetector(get())) }
    }
