package com.nothomealone.location.phone

import android.Manifest
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** What LocationBootReceiver checks before it starts sharing after a boot. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class LocationPermissionsTest {
    private val application: Application = ApplicationProvider.getApplicationContext()

    @Before
    fun setUp() {
        shadowOf(application).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_BACKGROUND_LOCATION,
        )
    }

    @Test
    fun locationWhileInUseIsNotEnoughForABoot() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        assertTrue(application.hasLocationPermission())
        assertFalse(application.hasBackgroundLocationPermission())
    }

    @Test
    fun backgroundWithApproximateLocationIsEnough() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_BACKGROUND_LOCATION)

        assertTrue(application.hasBackgroundLocationPermission())
    }

    @Test
    fun backgroundWithoutLocationIsNot() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_BACKGROUND_LOCATION)

        assertFalse(application.hasBackgroundLocationPermission())
    }
}
