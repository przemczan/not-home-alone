package com.nothomealone.notifications

import kotlinx.coroutines.flow.Flow

/** The member's unread notifications, which Today, More and the dot on its tab show. */
interface UnreadNotificationCount {
    /** The count, 0 until it has loaded. */
    val count: Flow<Int>
}
