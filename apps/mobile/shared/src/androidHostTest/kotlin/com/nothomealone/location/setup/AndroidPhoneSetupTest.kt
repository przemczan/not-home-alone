package com.nothomealone.location.setup

import android.Manifest
import android.app.Application
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.location.LocationManager
import android.os.PowerManager
import android.provider.Settings
import androidx.test.core.app.ApplicationProvider
import com.nothomealone.applock.AppTrips
import com.nothomealone.platform.ShownActivity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowBuild

/** What the permission set-up and "Sharing may stop" read of the phone, and where the maker's checklist opens. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class AndroidPhoneSetupTest {
    private val application: Application = ApplicationProvider.getApplicationContext()
    private val power = shadowOf(application.getSystemService(PowerManager::class.java))

    private fun setup(physicalActivity: Boolean = false) = AndroidPhoneSetup(application, ShownActivity(), AppTrips(), physicalActivity)

    @Before
    fun setUp() {
        shadowOf(application).denyPermissions(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACCESS_BACKGROUND_LOCATION,
            Manifest.permission.ACTIVITY_RECOGNITION,
        )
        shadowOf(application.getSystemService(LocationManager::class.java)).setLocationEnabled(true)
        power.setIgnoringBatteryOptimizations(application.packageName, true)
        ShadowBuild.setManufacturer("Google")
    }

    @Test
    fun aPhoneWithEverythingAllowedLacksNothing() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_BACKGROUND_LOCATION)

        val phone = setup().read()

        assertEquals(emptyList<MissingSetting>(), missingSettings(phone))
        assertEquals(null, phone.maker)
    }

    @Test
    fun readsWhatTheMemberLeftOff() {
        shadowOf(application).grantPermissions(Manifest.permission.ACCESS_FINE_LOCATION)
        power.setIgnoringBatteryOptimizations(application.packageName, false)
        shadowOf(application.getSystemService(LocationManager::class.java)).setLocationEnabled(false)

        val phone = setup().read()

        assertTrue(phone.location)
        assertFalse(phone.background)
        assertTrue(phone.batteryOptimised)
        assertFalse(phone.locationOn)
    }

    @Test
    fun batterySaverLimitsLocationOnlyWhileOnAndAsItsModeSays() {
        power.setLocationPowerSaveMode(PowerManager.LOCATION_MODE_GPS_DISABLED_WHEN_SCREEN_OFF)
        assertFalse(setup().read().batterySaverLimitsLocation)

        power.setIsPowerSaveMode(true)
        assertTrue(setup().read().batterySaverLimitsLocation)

        power.setLocationPowerSaveMode(PowerManager.LOCATION_MODE_NO_CHANGE)
        assertFalse(setup().read().batterySaverLimitsLocation)
    }

    @Test
    fun physicalActivityIsOfferedOnlyWhereTheBuildUsesItAndOnce() {
        assertEquals(PhysicalActivity.NotOffered, setup(physicalActivity = false).read().physicalActivity)

        val play = setup(physicalActivity = true)
        assertEquals(PhysicalActivity.NotAsked, play.read().physicalActivity)
        play.declinePhysicalActivity()
        assertEquals(PhysicalActivity.Declined, play.read().physicalActivity)
        shadowOf(application).grantPermissions(Manifest.permission.ACTIVITY_RECOGNITION)
        assertEquals(PhysicalActivity.Granted, play.read().physicalActivity)
    }

    @Test
    fun theMakerIsKnownByItsNameAndItsChecklistOnceDoneStaysDone() {
        ShadowBuild.setManufacturer("Xiaomi")
        val setup = setup()

        assertEquals(PhoneMaker.Xiaomi, setup.read().maker)
        assertFalse(setup.read().makerChecklistDone)
        setup.finishMakerChecklist()
        assertTrue(setup().read().makerChecklistDone)
    }

    @Test
    fun opensTheMakersOwnScreenWhereThePhoneHasIt() {
        ShadowBuild.setManufacturer("Xiaomi")
        val autostart = ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")
        shadowOf(application).checkActivities(true)
        shadowOf(application.packageManager).addActivityIfNotPresent(autostart)

        setup().openMakerSetting(MakerSetting.Autostart)

        assertEquals(autostart, shadowOf(application).nextStartedActivity.component)
    }

    @Test
    fun opensTheAppsPageWhereTheMakersScreenIsMissing() {
        ShadowBuild.setManufacturer("Huawei")
        shadowOf(application).checkActivities(true)
        val details = ComponentName("com.android.settings", "com.android.settings.InstalledAppDetails")
        val filter =
            IntentFilter(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                addCategory(Intent.CATEGORY_DEFAULT)
                addDataScheme("package")
            }
        shadowOf(application.packageManager).addActivityIfNotPresent(details)
        shadowOf(application.packageManager).addIntentFilterForActivity(details, filter)

        setup().openMakerSetting(MakerSetting.HuaweiAppLaunch)

        val started = shadowOf(application).nextStartedActivity
        assertEquals(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, started.action)
        assertEquals("package:${application.packageName}", started.dataString)
    }
}
