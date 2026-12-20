package com.nothomealone.location.phone

import android.Manifest
import android.app.Application
import android.content.Intent
import android.location.LocationManager
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AndroidPhoneLocationMonitorTest {
    private val application: Application = ApplicationProvider.getApplicationContext()
    private val locationManager = shadowOf(application.getSystemService(LocationManager::class.java))

    @Test
    fun withoutAnyLocationPermissionItIsRevoked() {
        shadowOf(application).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        locationManager.setLocationEnabled(true)

        assertEquals(PhoneLocationState.PermissionRevoked, AndroidPhoneLocationMonitor(application).state.value)
    }

    @Test
    fun approximateLocationAloneIsOk() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION)
        locationManager.setLocationEnabled(true)

        assertEquals(PhoneLocationState.Ok, AndroidPhoneLocationMonitor(application).state.value)
    }

    @Test
    fun locationSwitchedOffIsOff() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)
        locationManager.setLocationEnabled(false)

        assertEquals(PhoneLocationState.LocationOff, AndroidPhoneLocationMonitor(application).state.value)
    }

    @Test
    fun followsLocationSwitchedBackOn() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)
        locationManager.setLocationEnabled(false)
        val state = AndroidPhoneLocationMonitor(application).state
        assertEquals(PhoneLocationState.LocationOff, state.value)

        locationManager.setLocationEnabled(true)
        application.sendBroadcast(Intent(LocationManager.MODE_CHANGED_ACTION))
        shadowOf(Looper.getMainLooper()).idle()

        assertEquals(PhoneLocationState.Ok, state.value)
    }

    @Test
    fun aGrantSinceIsSeenWhenReadAgain() {
        shadowOf(application).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        locationManager.setLocationEnabled(true)
        val monitor = AndroidPhoneLocationMonitor(application)
        assertEquals(PhoneLocationState.PermissionRevoked, monitor.state.value)

        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        assertEquals(PhoneLocationState.Ok, monitor.state.value)
    }
}
