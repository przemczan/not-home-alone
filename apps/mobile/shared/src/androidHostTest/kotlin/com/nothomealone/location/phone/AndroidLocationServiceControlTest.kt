package com.nothomealone.location.phone

import android.Manifest
import android.app.Application
import android.app.ForegroundServiceStartNotAllowedException
import android.content.ComponentName
import android.content.ContextWrapper
import android.content.Intent
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AndroidLocationServiceControlTest {
    private val application: Application = ApplicationProvider.getApplicationContext()

    @Test
    fun startsTheLocationServiceWithTheLocationPermission() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        AndroidLocationServiceControl(application).start()

        assertEquals(ComponentName(application, LocationService::class.java), shadowOf(application).nextStartedService?.component)
    }

    @Test
    fun startsNothingWithoutTheLocationPermission() {
        shadowOf(application).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

        AndroidLocationServiceControl(application).start()

        assertNull(shadowOf(application).nextStartedService)
    }

    @Test
    fun aStartAndroidRefusesDoesNotCrash() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION)
        val refusing =
            object : ContextWrapper(application) {
                override fun startForegroundService(service: Intent?): ComponentName =
                    throw ForegroundServiceStartNotAllowedException("in the background")
            }
        val control = AndroidLocationServiceControl(refusing)

        control.start()

        assertFalse(control.running.value)
    }

    @Test
    fun aStartToLocateAsksForARunToLocateAlone() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        val start = AndroidLocationServiceControl(application).startToLocate()

        assertEquals(ServiceStart.Started, start)
        val intent = requireNotNull(shadowOf(application).nextStartedService)
        assertEquals(ComponentName(application, LocationService::class.java), intent.component)
        assertTrue(intent.getBooleanExtra(LocationService.EXTRA_LOCATE_ONLY, false))
    }

    @Test
    fun aStartToLocateAndroidRefusesSaysWhy() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)
        val refusing =
            object : ContextWrapper(application) {
                override fun startForegroundService(service: Intent?): ComponentName =
                    throw ForegroundServiceStartNotAllowedException("in the background")
            }

        val start = AndroidLocationServiceControl(refusing).startToLocate()

        assertTrue((start as ServiceStart.Refused).why.contains("in the background"))
    }

    @Test
    fun aStartToLocateWithoutTheLocationPermissionIsRefused() {
        shadowOf(application).denyPermissions(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

        val start = AndroidLocationServiceControl(application).startToLocate()

        assertEquals(ServiceStart.Refused("no location permission"), start)
        assertNull(shadowOf(application).nextStartedService)
    }
}
