package com.nothomealone

import com.nothomealone.auth.PhoneAccountSignIn
import com.nothomealone.location.phone.LocationManagerSource
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.location.phone.MovementDetector
import com.nothomealone.location.phone.SignificantMotionDetector
import com.nothomealone.location.setup.AndroidPhoneSetup
import com.nothomealone.location.setup.PhoneSetup
import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What differs on the F-Droid build: no phone Google account sign-in, as its picker needs Google's non-free
 * libraries (docs/mobile-app/decisions/0011); and positions through the platform's `LocationManager`, with
 * significant motion alone to sense movement, so no "Physical activity" step, as the fused provider and activity
 * transitions are Play services (docs/location/decisions/0003). The platform module has the same defaults; this
 * says so on purpose.
 */
val flavorModule: Module =
    module {
        single<PhoneAccountSignIn> { PhoneAccountSignIn.Unavailable }
        single<LocationSource> { LocationManagerSource(get()) }
        single<MovementDetector> { SignificantMotionDetector(get()) }
        single<PhoneSetup> { AndroidPhoneSetup(get(), get(), get(), offersPhysicalActivity = false) }
    }
