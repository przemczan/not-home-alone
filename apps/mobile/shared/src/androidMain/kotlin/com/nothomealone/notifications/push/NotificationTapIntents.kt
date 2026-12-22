package com.nothomealone.notifications.push

import android.content.Intent

/** The extras a shown push's tap opens the app with, which MainActivity reads back with [notificationTap]. */
object NotificationTapExtras {
    const val ID = "com.nothomealone.notification.ID"
    const val LINK = "com.nothomealone.notification.LINK"

    /** The push's action, such as `locate`; absent for a notification. */
    const val ACTION = "com.nothomealone.notification.ACTION"
}

/**
 * The app's manifest's unexported alias of MainActivity that a tap opens. MainActivity itself is exported for
 * the launcher, so any app could start it with a tap's extras, such as to "locate now"; only the app reaches this.
 */
const val NOTIFICATION_TAP_ACTIVITY = "com.nothomealone.NotificationTapActivity"

/**
 * The tap this intent carries; null for any other intent, one that didn't come through
 * [NOTIFICATION_TAP_ACTIVITY], or one opened again from Recents, whose tap was opened when it first came.
 */
fun Intent.notificationTap(): NotificationTap? {
    if (component?.className != NOTIFICATION_TAP_ACTIVITY) return null
    if (flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
    val id = getStringExtra(NotificationTapExtras.ID) ?: return null
    val link = getStringExtra(NotificationTapExtras.LINK) ?: return null
    return NotificationTap(id = id, link = link, action = getStringExtra(NotificationTapExtras.ACTION))
}
