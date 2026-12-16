package com.nothomealone.notifications.push

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_push_channel_other
import com.nothomealone.settings.notifications.moduleName
import com.nothomealone.shared.R
import org.jetbrains.compose.resources.getString

/**
 * Shows a push as an Android notification (docs/notifications/spec.md#the-mobile-apps-push). Each module
 * has its own channel, named by the module's name in the app's language, so the member can silence one
 * module in Android's settings; a module the app doesn't know goes to "Other notifications". The channel is
 * made again on each push, which renames it after a change of language. A newer push of the same tag
 * replaces the one shown, and a tap opens the app's activity with the notification's id and link.
 */
class NotificationPresenter(
    private val context: Context,
    private val moduleNameOf: suspend (namespace: String) -> String? = { namespace -> moduleName(namespace)?.let { getString(it) } },
    private val otherChannelName: suspend () -> String = { getString(Res.string.mobile_push_channel_other) },
) {
    private val notifications = NotificationManagerCompat.from(context)

    /** Shows [payload]; nothing when Android doesn't let the app show notifications. */
    suspend fun show(payload: PushPayload) {
        if (!mayShow()) return
        val channelId = channelFor(payload.namespace)
        val notification =
            NotificationCompat
                .Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_notification)
                .setContentTitle(payload.title)
                .apply {
                    if (payload.body.isNotEmpty()) {
                        setContentText(payload.body)
                        setStyle(NotificationCompat.BigTextStyle().bigText(payload.body))
                    }
                }.setAutoCancel(true)
                .setContentIntent(tapIntent(payload))
                .build()
        notify(payload.tag, notification)
    }

    private fun mayShow(): Boolean {
        val permitted =
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        return permitted && notifications.areNotificationsEnabled()
    }

    /** The module's channel, made or renamed now; the fallback channel for a module the app doesn't know. */
    private suspend fun channelFor(namespace: String): String {
        val moduleName = moduleNameOf(namespace)
        val (id, name) = if (moduleName != null) "$MODULE_CHANNEL_PREFIX$namespace" to moduleName else OTHER_CHANNEL to otherChannelName()
        notifications.createNotificationChannel(
            NotificationChannelCompat.Builder(id, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName(name).build(),
        )
        return id
    }

    private fun tapIntent(payload: PushPayload): PendingIntent {
        val open =
            (context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent().setPackage(context.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra(NotificationTapExtras.ID, payload.id)
                .putExtra(NotificationTapExtras.LINK, payload.link)
        return PendingIntent.getActivity(
            context,
            payload.tag.hashCode(),
            open,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    // mayShow checked the permission just before.
    @SuppressLint("MissingPermission")
    private fun notify(
        tag: String,
        notification: Notification,
    ) = notifications.notify(tag, NOTIFICATION_ID, notification)

    internal companion object {
        const val MODULE_CHANNEL_PREFIX = "module."
        const val OTHER_CHANNEL = "other"
        const val NOTIFICATION_ID = 0
    }
}
