package com.nothomealone

import android.content.Context
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.nothomealone.auth.GooglePhoneAccountSignIn
import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.location.ActivityTransitionDetector
import com.nothomealone.location.AnyMovementDetector
import com.nothomealone.location.FusedLocationSource
import com.nothomealone.location.GoogleFamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.MapLibreFamilyMap
import com.nothomealone.location.phone.LocationManagerSource
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.SignificantMotionDetector
import com.nothomealone.location.setup.AndroidPhoneSetup
import com.nothomealone.location.setup.PhoneSetup
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What only the Play build has (docs/mobile-app/decisions/0011): the phone's Google account picker, and
 * for location the fused provider and activity transitions, with "Physical activity" among the setup's steps
 * (docs/location/decisions/0003). They replace the platform module's, as initKoin loads this module last. A
 * phone without Play services takes positions through the platform's `LocationManager`, as the F-Droid build
 * does. The map adds Google Maps to MapLibre (docs/location/maps.md#map-libraries).
 */
val flavorModule: Module =
    module {
        single<PhoneAccountSignIn> { GooglePhoneAccountSignIn(get(), get(), BuildConfig.GOOGLE_SERVER_CLIENT_ID) }
        single<LocationSource> {
            val context = get<Context>()
            val playServices = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
            if (playServices == ConnectionResult.SUCCESS) FusedLocationSource(context) else LocationManagerSource(context)
        }
        single<MovementDetector> { AnyMovementDetector(ActivityTransitionDetector(get()), SignificantMotionDetector(get())) }
        // Activity transitions need "Physical activity", which the setup offers as optional (design 6.4).
        single<PhoneSetup> { AndroidPhoneSetup(get(), get(), get(), offersPhysicalActivity = true) }
        // Google Maps only in a build made with the publisher's key, which the SDK reads from the manifest alone.
        single {
            FamilyMapRenderers(
                mapLibre = MapLibreFamilyMap,
                googleMaps = GoogleFamilyMap.takeIf { BuildConfig.HAS_GOOGLE_MAPS_KEY },
            )
        }
    }
