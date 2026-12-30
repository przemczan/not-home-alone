package com.nothomealone.location.phone

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_notification_channel
import com.nothomealone.resources.location_phone_notification_title
import com.nothomealone.resources.location_phone_notification_using
import com.nothomealone.shared.R
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.jetbrains.compose.resources.getString
import org.koin.core.component.KoinComponent
import org.koin.core.component.get
import org.koin.core.component.inject

/**
 * The `location` foreground service, which runs while the member shares, or their own reminders or connections
 * need it (docs/location/android.md#the-location-service): one [SharingSession] a run, which takes the fixes, queues them and sends them, and says when to stop.
 *
 * - **Its notification** says what the location is used for: with whom the member shares, their own reminders
 *   and connections, and when nobody in the family sees it. It is in a low-importance channel of its own: silent, no badge, ongoing, and a tap opens the app.
 *   Until the server says what for, it says only that the location is used.
 * - **After a boot or a kill** the process is new and the kept session not read yet, so it reads it first;
 *   [SharingSession] waits while the session is starting and ends once nobody is signed in.
 * - **Sticky:** Android starts it again after killing it, and it goes on.
 *
 * - **For "locate now" alone** ([EXTRA_LOCATE_ONLY]): the run goes live and stops once live mode ends,
 *   unless the server said meanwhile that the member shares ([SharingSession.run]). Android starting it
 *   again after a kill gives no intent, so that run is an ordinary one, which stops unless the member shares.
 *
 * Android may refuse the foreground start, on Android 12 and newer from the background, on 14 and newer
 * without the location permission; it then stops at once. No wake lock: location callbacks wake the app
 * themselves.
 */
class LocationService :
    Service(),
    KoinComponent {
    private val control: AndroidLocationServiceControl by inject()
    private val auth: AuthRepository by inject()
    private val status: SharingStatus by inject()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var sharing: Job? = null

    override fun onCreate() {
        super.onCreate()
        control.serviceRunning(true)
    }

    override fun onStartCommand(
        intent: Intent?,
        flags: Int,
        startId: Int,
    ): Int {
        if (!startInForeground()) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (sharing == null) {
            val locateOnly = intent?.getBooleanExtra(EXTRA_LOCATE_ONLY, false) == true
            sharing = scope.launch { share(locateOnly) }
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        scope.cancel()
        control.serviceRunning(false)
        super.onDestroy()
    }

    /** Within the start, as Android asks; false when it may not. */
    private fun startInForeground(): Boolean {
        // The texts are Compose resources, read by a suspend call; reading them is a small file read.
        val (channelName, title) =
            runBlocking {
                getString(Res.string.location_phone_notification_channel) to getString(Res.string.location_phone_notification_using)
            }
        NotificationManagerCompat.from(this).createNotificationChannel(
            NotificationChannelCompat
                .Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(channelName)
                .setShowBadge(false)
                .build(),
        )
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0
        return try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification(title, text = null), type)
            true
        } catch (refused: IllegalStateException) {
            // ForegroundServiceStartNotAllowedException, an IllegalStateException, on Android 12 and newer.
            Log.w(LOCATION_LOG_TAG, "the location service may not run now", refused)
            false
        } catch (refused: SecurityException) {
            Log.w(LOCATION_LOG_TAG, "the location service may not run now", refused)
            false
        }
    }

    /** One run, then the service stops: the session said why, or something failed, which the log keeps. */
    private suspend fun share(locateOnly: Boolean) {
        try {
            if (auth.session.value == SessionState.Starting) auth.restore()
            coroutineScope {
                val session = get<SharingSession>()
                val use = launch { session.use.filterNotNull().collectLatest { showUse(it) } }
                session.run(locateOnly)
                // Done before the notification goes, so it doesn't come back.
                use.cancel()
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failed: Exception) {
            Log.e(LOCATION_LOG_TAG, "sharing failed", failed)
        }
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private suspend fun showUse(use: PhoneUse) =
        when (use) {
            is PhoneUse.Sharing -> {
                showNotification(getString(Res.string.location_phone_notification_title), text = null)
                showViewers(use)
            }

            is PhoneUse.Private -> {
                showNotification(
                    getString(Res.string.location_phone_notification_using),
                    getString(privateUseText(use)),
                )
            }
        }

    /** Names the viewers in the notification once they load, and what else [use] is for; offline it keeps the title alone. */
    private suspend fun showViewers(use: PhoneUse.Sharing) {
        val viewers =
            try {
                status.load().viewers
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                return
            }
        if (viewers.isEmpty()) return
        showNotification(getString(Res.string.location_phone_notification_title), sharingNotificationText(viewers, use))
    }

    private fun showNotification(
        title: String,
        text: String?,
    ) {
        if (maySendNotifications()) notify(notification(title, text))
    }

    private fun maySendNotifications(): Boolean =
        (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || granted(Manifest.permission.POST_NOTIFICATIONS)) &&
            NotificationManagerCompat.from(this).areNotificationsEnabled()

    // maySendNotifications checked the permission just before.
    @SuppressLint("MissingPermission")
    private fun notify(notification: Notification) = NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, notification)

    private fun notification(
        title: String,
        text: String?,
    ): Notification =
        NotificationCompat
            .Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(title)
            .setContentText(text)
            // Opened out, a text longer than its one line is read whole.
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openApp())
            .build()

    /** Opens the app's launch activity. */
    private fun openApp(): PendingIntent? =
        packageManager.getLaunchIntentForPackage(packageName)?.let { open ->
            PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }

    internal companion object {
        /** A run for "locate now" alone, which [AndroidLocationServiceControl.startToLocate] asks for. */
        const val EXTRA_LOCATE_ONLY = "com.nothomealone.location.LOCATE_ONLY"

        private const val CHANNEL = "location.sharing"
        private const val NOTIFICATION_ID = 1
    }
}
