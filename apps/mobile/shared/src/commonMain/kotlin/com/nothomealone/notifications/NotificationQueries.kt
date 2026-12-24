package com.nothomealone.notifications

/**
 * The QueryCache keys of the member's notifications: the list, the newest unread one and the unread count sit
 * under [ROOT], so a `notifications-changed` event invalidates them all at once.
 */
object NotificationQueries {
    const val ROOT = "notifications"
    const val LIST = "$ROOT/list"
    const val NEWEST_UNREAD = "$ROOT/newest-unread"
    const val UNREAD_COUNT = "$ROOT/unread-count"
}
