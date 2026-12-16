package com.nothomealone.notifications

import kotlinx.coroutines.flow.Flow

/** The member's unread notifications, which the bell on every tab root shows (design 3.2). */
interface UnreadNotificationCount {
    /** The count, 0 until it has loaded. */
    val count: Flow<Int>
}
