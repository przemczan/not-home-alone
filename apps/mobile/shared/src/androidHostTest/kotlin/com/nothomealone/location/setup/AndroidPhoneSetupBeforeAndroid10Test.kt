package com.nothomealone.location.setup

import android.Manifest
import android.app.Application
import androidx.test.core.app.ApplicationProvider
import com.nothomealone.applock.AppTrips
import com.nothomealone.platform.ShownActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Android 9 and before: location has no background step, and "Physical activity" isn't the member's to grant. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class AndroidPhoneSetupBeforeAndroid10Test {
    private val application: Application = ApplicationProvider.getApplicationContext()

    @Test
    fun locationAloneSharesInTheBackgroundAndNoPhysicalActivityIsAsked() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)

        val setup = AndroidPhoneSetup(application, ShownActivity(), AppTrips(), offersPhysicalActivity = true)
        val phone = setup.read()

        assertTrue(phone.background)
        assertEquals(PhysicalActivity.NotOffered, phone.physicalActivity)
        assertEquals(null, setup.backgroundOptionLabel())
    }
}
