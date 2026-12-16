package com.nothomealone.notifications

/**
 * The QueryCache keys of the member's notifications: the list and the unread count sit under [ROOT], so a
 * `notifications-changed` event invalidates both at once.
 */
object NotificationQueries {
    const val ROOT = "notifications"
    const val LIST = "$ROOT/list"
    const val UNREAD_COUNT = "$ROOT/unread-count"
}
