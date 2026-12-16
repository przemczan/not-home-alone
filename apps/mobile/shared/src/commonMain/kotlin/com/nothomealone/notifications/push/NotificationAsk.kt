package com.nothomealone.notifications.push

import com.nothomealone.platform.DevicePreferences
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * The in-context notification ask over Today (design 1.7, docs/mobile-app/decisions/0020): shown once on
 * this phone, after the first sign-in, when Android asks the member and push could work, which leaves out
 * Android 8 to 12, a shared device and the F-Droid build with no distributor. After that the member asks
 * only from Settings › Notifications.
 */
class NotificationAsk(
    private val registrar: PushRegistrar,
    private val permission: NotificationPermission,
    private val devicePreferences: DevicePreferences,
) {
    val shouldAsk: Flow<Boolean> =
        combine(registrar.state, devicePreferences.notificationAskShown) { state, shown ->
            !shown && permission.asksMember && state == PushState.PermissionNeeded
        }.distinctUntilChanged()

    /** "Turn on notifications": Android's dialog, then the registration at once when allowed. */
    suspend fun turnOn() {
        devicePreferences.setNotificationAskShown()
        registrar.requestPermission()
    }

    /** "Not now", a swipe down or back: the app doesn't ask by itself again. */
    suspend fun notNow() = devicePreferences.setNotificationAskShown()
}
