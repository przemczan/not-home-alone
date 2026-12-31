package com.nothomealone.location.setup

import com.nothomealone.applock.AppTrips
import com.nothomealone.location.phone.PhoneLocationMonitor
import com.nothomealone.location.phone.PhoneLocationState
import com.nothomealone.location.phone.allowsAlways
import com.nothomealone.location.phone.allowsBackgroundRefresh
import com.nothomealone.location.phone.allowsLocation
import com.nothomealone.location.phone.allowsPrecise
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import platform.CoreLocation.CLLocationManager
import platform.CoreLocation.CLLocationManagerDelegateProtocol
import platform.CoreLocation.kCLAuthorizationStatusAuthorizedWhenInUse
import platform.CoreLocation.kCLAuthorizationStatusNotDetermined
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.Foundation.NSURL
import platform.Foundation.NSUserDefaults
import platform.UIKit.UIApplication
import platform.UIKit.UIApplicationDidBecomeActiveNotification
import platform.UIKit.UIApplicationOpenSettingsURLString
import platform.UIKit.UIApplicationWillResignActiveNotification
import platform.darwin.NSObject
import kotlin.time.Duration.Companion.seconds

/**
 * iOS's side of the set-up (docs/mobile-app/decisions/0038): While Using, then Always, and the app's page in Settings
 * once iOS won't ask again, each a trip for the app lock. What only Android has reads as lacking nothing. Main thread only.
 */
internal class IosPhoneSetup(
    private val phoneLocation: PhoneLocationMonitor,
    private val trips: AppTrips,
    private val kept: NSUserDefaults = NSUserDefaults.standardUserDefaults,
) : PhoneSetup {
    private val permission = Permission()
    private val attention = Attention()

    override val words = iphoneSetupWords

    override fun read(): PhoneReadiness {
        // With Location Services off iOS says nothing of the permission, so that alone is named.
        val locationOn = phoneLocation.state.value != PhoneLocationState.LocationOff
        val manager = permission.manager
        return PhoneReadiness(
            location = !locationOn || allowsLocation(manager.authorizationStatus),
            background = !locationOn || manager.allowsAlways,
            locationOn = locationOn,
            precise = !locationOn || manager.allowsPrecise,
            backgroundRefresh = allowsBackgroundRefresh(),
        )
    }

    override fun backgroundOptionLabel(): String? = null

    override suspend fun requestLocation() {
        if (permission.status.value != kCLAuthorizationStatusNotDetermined) return openSettingsAndWait()
        trips.during {
            permission.manager.requestWhenInUseAuthorization()
            permission.status.first { it != kCLAuthorizationStatusNotDetermined }
        }
    }

    override suspend fun requestBackground() {
        // iOS asks once in the app's life, and says nothing when it doesn't ask, as after "Allow Once".
        val mayAsk = permission.status.value == kCLAuthorizationStatusAuthorizedWhenInUse && !kept.boolForKey(ALWAYS_ASKED)
        if (!mayAsk) return openSettingsAndWait()
        kept.setBool(true, ALWAYS_ASKED)
        if (!trips.during { attention.awayAndBack { permission.manager.requestAlwaysAuthorization() } }) return openSettingsAndWait()
        // The answer comes a moment after the dialog goes; none comes when the member kept While Using.
        withTimeoutOrNull(ANSWER_WAIT) { permission.status.first { it != kCLAuthorizationStatusAuthorizedWhenInUse } }
    }

    override suspend fun requestBatteryOptimisationOff() = Unit

    override suspend fun openUnusedAppRestrictions() = Unit

    override suspend fun requestPhysicalActivity() = Unit

    override fun declinePhysicalActivity() = Unit

    override fun openMakerSetting(setting: MakerSetting) = Unit

    override fun finishMakerChecklist() = Unit

    override fun stepsOpened(use: SetupUse): Boolean = kept.boolForKey(stepsOpenedKey(use))

    override fun recordStepsOpened(use: SetupUse) = kept.setBool(true, stepsOpenedKey(use))

    // iOS opens no other page of Settings from an app; the words say where the switch is.
    override fun openLocationSettings() = openAppSettings()

    override fun openBatterySaverSettings() = Unit

    override fun openAppSettings() {
        val page = NSURL.URLWithString(UIApplicationOpenSettingsURLString) ?: return
        UIApplication.sharedApplication.openURL(page, options = emptyMap<Any?, Any>(), completionHandler = null)
    }

    private suspend fun openSettingsAndWait() {
        trips.during { attention.awayAndBack(::openAppSettings) }
    }

    private companion object {
        const val ALWAYS_ASKED = "location.alwaysAsked"

        val ANSWER_WAIT = 1.seconds

        /** The one for sharing is older than the others, and keeps its name so the steps don't open again. */
        fun stepsOpenedKey(use: SetupUse): String =
            when (use) {
                SetupUse.Sharing -> "location.stepsOpened"
                SetupUse.OwnReminders -> "location.stepsOpenedForOwnReminders"
                SetupUse.Connections -> "location.stepsOpenedForConnections"
                SetupUse.EveryUse -> "location.stepsOpenedForEveryUse"
            }
    }
}

/** The app's location permission, with each change of it. */
private class Permission :
    NSObject(),
    CLLocationManagerDelegateProtocol {
    val manager = CLLocationManager()
    val status = MutableStateFlow(manager.authorizationStatus)

    init {
        manager.delegate = this
    }

    override fun locationManagerDidChangeAuthorization(manager: CLLocationManager) {
        status.value = manager.authorizationStatus
    }
}

/** Whether the member looks at the app itself, rather than at a dialog of iOS's over it or at another app. */
private class Attention {
    private val onApp = MutableStateFlow(true)

    init {
        follow(UIApplicationDidBecomeActiveNotification, onApp = true)
        follow(UIApplicationWillResignActiveNotification, onApp = false)
    }

    /** Does [leave] and waits until the member is back in the app; false when nothing took them away. */
    suspend fun awayAndBack(leave: () -> Unit): Boolean {
        leave()
        withTimeoutOrNull(LEAVE_WAIT) { onApp.first { !it } } ?: return false
        onApp.first { it }
        return true
    }

    private fun follow(
        notification: String?,
        onApp: Boolean,
    ) {
        NSNotificationCenter.defaultCenter.addObserverForName(notification, `object` = null, queue = NSOperationQueue.mainQueue) {
            this.onApp.value = onApp
        }
    }

    private companion object {
        val LEAVE_WAIT = 2.seconds
    }
}
