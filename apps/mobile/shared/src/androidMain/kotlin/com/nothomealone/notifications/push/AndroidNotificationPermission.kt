package com.nothomealone.notifications.push

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import com.nothomealone.applock.AppTrips
import com.nothomealone.platform.ShownActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * Android's permission to show notifications. From Android 13 it is POST_NOTIFICATIONS, which the app
 * asks for with Android's dialog from the activity on screen; Android says nothing of a dialog never
 * shown, so the app keeps whether it asked. After a "Don't allow" Android may show the dialog once more,
 * which `shouldShowRequestPermissionRationale` tells; after the second, only Android's settings can turn
 * notifications on. Before Android 13 notifications are on unless the member turned them off in settings.
 */
class AndroidNotificationPermission(
    private val context: Context,
    private val shownActivity: ShownActivity,
    private val trips: AppTrips,
) : NotificationPermission {
    private val preferences by lazy { context.getSharedPreferences(PREFERENCES_FILE, Context.MODE_PRIVATE) }

    override val asksMember: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU

    override fun status(): PermissionStatus {
        val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
        if (!asksMember) return if (enabled) PermissionStatus.Granted else PermissionStatus.Blocked
        if (permissionGranted()) return if (enabled) PermissionStatus.Granted else PermissionStatus.Blocked
        val asked = preferences.getBoolean(ASKED, false)
        val mayAskAgain = shownActivity.current?.shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) == true
        return if (!asked || mayAskAgain) PermissionStatus.CanAsk else PermissionStatus.Blocked
    }

    override suspend fun request(): Boolean {
        val activity = shownActivity.current as? ComponentActivity
        if (!asksMember || permissionGranted() || activity == null) return status() == PermissionStatus.Granted
        return withContext(Dispatchers.Main) {
            preferences.edit { putBoolean(ASKED, true) }
            trips.during { activity.askToShowNotifications() }
        }
    }

    private suspend fun ComponentActivity.askToShowNotifications(): Boolean =
        suspendCancellableCoroutine { answer ->
            lateinit var launcher: ActivityResultLauncher<String>
            launcher =
                activityResultRegistry.register(REQUEST_KEY, ActivityResultContracts.RequestPermission()) { granted ->
                    launcher.unregister()
                    if (answer.isActive) answer.resume(granted)
                }
            answer.invokeOnCancellation { launcher.unregister() }
            launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

    override fun openSettings() {
        val launchContext: Context = shownActivity.current ?: context
        val settings =
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        if (launchContext !is Activity) settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        launchContext.startActivity(settings)
    }

    private fun permissionGranted(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private companion object {
        const val PREFERENCES_FILE = "notification_permission"
        const val ASKED = "asked"
        const val REQUEST_KEY = "com.nothomealone.notifications.permission"
    }
}
