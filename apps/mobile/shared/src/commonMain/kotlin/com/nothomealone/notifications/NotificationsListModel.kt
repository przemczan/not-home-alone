package com.nothomealone.notifications

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.data.cache.LoadState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlin.time.Instant

/**
 * The Notifications list's state (design 3.2): how many pages it shows, and what the member marked read
 * here, shown read at once while the server is told and the list loads again.
 */
internal class NotificationsListModel(
    private val repository: NotificationsRepository,
) {
    private val pages = MutableStateFlow(1)

    val list: Flow<LoadState<NotificationList>> = repository.list { pages.value }

    private var markedRead by mutableStateOf(emptySet<String>())
    private var readUntil by mutableStateOf<Instant?>(null)

    /** Whether a page is loading as the list's end came into view, so it asks only once. */
    var loadingMore by mutableStateOf(false)
        private set

    fun isRead(notification: Notification): Boolean =
        notification.readAt != null ||
            notification.id in markedRead ||
            readUntil?.let { notification.createdAt <= it } == true

    /** The unread notifications, then the earlier ones, each newest first. */
    fun sections(list: NotificationList): Pair<List<Notification>, List<Notification>> = list.notifications.partition { !isRead(it) }

    /**
     * How many notifications are new. While the [list] has pages not loaded yet, the server's own count ([onServer])
     * says more than the rows do, unless everything up to the newest was just marked read.
     */
    fun newCount(
        list: NotificationList,
        onServer: Int,
    ): Int {
        val shown = list.notifications.count { !isRead(it) }
        val allMarked = readUntil?.let { until -> list.notifications.all { it.createdAt <= until } } == true
        return if (list.hasOlder && !allMarked) maxOf(shown, onServer) else shown
    }

    suspend fun refresh() = repository.refreshList()

    /** Loads the next page, or the one that failed again. */
    suspend fun loadMore(list: NotificationList) {
        if (loadingMore || !list.hasOlder) return
        loadingMore = true
        try {
            if (!list.olderFailed) pages.update { it + 1 }
            repository.refreshList()
        } finally {
            loadingMore = false
        }
    }

    /** Marks [notification] read; false when the server couldn't, and it shows unread again. */
    suspend fun markRead(notification: Notification): Boolean {
        if (isRead(notification)) return true
        markedRead = markedRead + notification.id
        return attempt({ repository.markRead(notification.id) }) { markedRead = markedRead - notification.id }
    }

    /** Marks every notification up to the newest shown read; false when the server couldn't. */
    suspend fun markAllRead(list: NotificationList): Boolean {
        val newest = list.notifications.maxOfOrNull { it.createdAt } ?: return true
        val before = readUntil
        readUntil = newest
        return attempt({ repository.markAllRead(newest) }) { readUntil = before }
    }

    private inline fun attempt(
        action: () -> Unit,
        undo: () -> Unit,
    ): Boolean =
        try {
            action()
            true
        } catch (cancelled: CancellationException) {
            undo()
            throw cancelled
        } catch (_: Exception) {
            undo()
            false
        }
}
