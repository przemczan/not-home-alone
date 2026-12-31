package com.nothomealone.location.setup

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.IntentCompat
import androidx.core.content.edit
import androidx.core.location.LocationManagerCompat
import com.nothomealone.applock.AppTrips
import com.nothomealone.location.phone.granted
import com.nothomealone.location.phone.hasLocationPermission
import com.nothomealone.platform.ShownActivity

/**
 * The permission set-up on Android (docs/location/android.md#permissions-in-steps). Android's dialogs and settings pages start
 * from the activity on screen and are waited for, so the steps read the phone again once the member is back.
 *
 * Android says nothing of a permission dialog it no longer shows, so the app keeps whether it asked: after a
 * refusal it asks once more while `shouldShowRequestPermissionRationale` says it may, and then opens the app's page
 * in Android's settings instead. "Pause app activity if unused" is read with
 * `PackageManager.isAutoRevokeWhitelisted`, as androidx's `getUnusedAppRestrictionsStatus` does from Android 12,
 * at once rather than through a future.
 */
class AndroidPhoneSetup(
    private val context: Context,
    private val shownActivity: ShownActivity,
    private val trips: AppTrips,
    /** Whether this build offers "Physical activity": the `play` build's activity transitions use it. */
    private val offersPhysicalActivity: Boolean,
) : PhoneSetup {
    override val words = androidSetupWords
    private val preferences by lazy { context.getSharedPreferences(PREFERENCES_FILE, Context.MODE_PRIVATE) }
    private val power = context.getSystemService(PowerManager::class.java)
    private val locationManager = context.getSystemService(LocationManager::class.java)

    override fun read(): PhoneReadiness =
        PhoneReadiness(
            location = context.hasLocationPermission(),
            background = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || context.granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION),
            batteryOptimised = !power.isIgnoringBatteryOptimizations(context.packageName),
            unusedAppRestrictions = unusedAppRestrictions(),
            maker = PhoneMaker.of(Build.MANUFACTURER),
            makerChecklistDone = preferences.getBoolean(MAKER_CHECKLIST_DONE, false),
            physicalActivity = physicalActivity(),
            locationOn = LocationManagerCompat.isLocationEnabled(locationManager),
            batterySaverLimitsLocation = batterySaverLimitsLocation(),
        )

    override fun backgroundOptionLabel(): String? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) context.packageManager.backgroundPermissionOptionLabel.toString() else null

    override suspend fun requestLocation() =
        requestOrOpenSettings(LOCATION_ASKED, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)

    // From Android 11 asking for it opens the app's location settings page rather than a dialog.
    override suspend fun requestBackground() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            requestOrOpenSettings(BACKGROUND_ASKED, Manifest.permission.ACCESS_BACKGROUND_LOCATION)
        }
    }

    // The direct dialog in both builds (docs/location/android.md#permissions-in-steps); the list of apps where it has none.
    @SuppressLint("BatteryLife")
    override suspend fun requestBatteryOptimisationOff() {
        val dialog = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, packageUri())
        if (!startAndWait(dialog)) startAndWait(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }

    override suspend fun openUnusedAppRestrictions() {
        startAndWait(IntentCompat.createManageUnusedAppRestrictionsIntent(context, context.packageName))
    }

    override suspend fun requestPhysicalActivity() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        val activity = shownActivity.current as? ComponentActivity ?: return
        declinePhysicalActivity()
        trips.during { activity.launchAndWait(ActivityResultContracts.RequestPermission(), Manifest.permission.ACTIVITY_RECOGNITION) }
    }

    override fun declinePhysicalActivity() = preferences.edit { putBoolean(PHYSICAL_ACTIVITY_ASKED, true) }

    override fun openMakerSetting(setting: MakerSetting) {
        val opened = makerScreens(context, PhoneMaker.of(Build.MANUFACTURER), setting).any(::start)
        if (!opened) openAppSettings()
    }

    override fun finishMakerChecklist() = preferences.edit { putBoolean(MAKER_CHECKLIST_DONE, true) }

    override fun stepsOpened(use: SetupUse): Boolean = preferences.getBoolean(stepsOpenedKey(use), false)

    override fun recordStepsOpened(use: SetupUse) = preferences.edit { putBoolean(stepsOpenedKey(use), true) }

    override fun openLocationSettings() {
        start(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
    }

    override fun openBatterySaverSettings() {
        if (!start(Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS))) start(Intent(Settings.ACTION_SETTINGS))
    }

    override fun openAppSettings() {
        start(appDetails())
    }

    /** Android 12's "Pause app activity if unused", on unless the member exempted the app. */
    private fun unusedAppRestrictions(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !context.packageManager.isAutoRevokeWhitelisted

    private fun physicalActivity(): PhysicalActivity =
        when {
            !offersPhysicalActivity || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q -> PhysicalActivity.NotOffered
            context.granted(Manifest.permission.ACTIVITY_RECOGNITION) -> PhysicalActivity.Granted
            preferences.getBoolean(PHYSICAL_ACTIVITY_ASKED, false) -> PhysicalActivity.Declined
            else -> PhysicalActivity.NotAsked
        }

    /** Battery Saver limits location only while it is on, and only as its location mode says (Android 9 and newer). */
    private fun batterySaverLimitsLocation(): Boolean =
        power.isPowerSaveMode &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
            power.locationPowerSaveMode != PowerManager.LOCATION_MODE_NO_CHANGE

    /** Android's dialog for [permissions] while it may still show it, else the app's page in its settings. */
    private suspend fun requestOrOpenSettings(
        askedKey: String,
        vararg permissions: String,
    ) {
        val activity = shownActivity.current as? ComponentActivity ?: return
        val asked = preferences.getBoolean(askedKey, false)
        if (!asked || permissions.any(activity::shouldShowRequestPermissionRationale)) {
            preferences.edit { putBoolean(askedKey, true) }
            trips.during { activity.launchAndWait(ActivityResultContracts.RequestMultiplePermissions(), arrayOf(*permissions)) }
        } else {
            startAndWait(appDetails())
        }
    }

    /** Starts [intent] for a result from the activity on screen and waits for it; false when nothing takes it. */
    private suspend fun startAndWait(intent: Intent): Boolean {
        val activity = shownActivity.current as? ComponentActivity ?: return false
        return trips.during { activity.launchAndWait(ActivityResultContracts.StartActivityForResult(), intent) }
    }

    /** Starts [intent] from the activity on screen, or the app's context; false when nothing takes it or may. */
    private fun start(intent: Intent): Boolean {
        val launchContext: Context = shownActivity.current ?: context
        if (launchContext !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            launchContext.startActivity(intent)
            true
        } catch (_: ActivityNotFoundException) {
            false
        } catch (_: SecurityException) {
            // A maker's screen that isn't exported to other apps.
            false
        }
    }

    private fun appDetails(): Intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri())

    private fun packageUri(): Uri = Uri.fromParts("package", context.packageName, null)

    private companion object {
        const val PREFERENCES_FILE = "location_setup"
        const val LOCATION_ASKED = "location_asked"
        const val BACKGROUND_ASKED = "background_asked"
        const val PHYSICAL_ACTIVITY_ASKED = "physical_activity_asked"
        const val MAKER_CHECKLIST_DONE = "maker_checklist_done"

        /** The one for sharing is older than the others, and keeps its name so the steps don't open again. */
        fun stepsOpenedKey(use: SetupUse): String =
            when (use) {
                SetupUse.Sharing -> "steps_opened_on_first_open"
                SetupUse.OwnReminders -> "steps_opened_for_own_reminders"
                SetupUse.Connections -> "steps_opened_for_connections"
                SetupUse.EveryUse -> "steps_opened_for_every_use"
            }
    }
}
