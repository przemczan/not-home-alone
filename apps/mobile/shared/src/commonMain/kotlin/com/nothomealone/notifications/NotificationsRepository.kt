package com.nothomealone.notifications

import com.nothomealone.api.models.MarkAllNotificationsReadRequest
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlin.time.Instant

/**
 * The member's notifications (design 3.2) from `/api/v1/notifications`: the list a page at a time, the
 * unread count and the newest unread one, which Today and More show, and marking them read. All sit under [NotificationQueries.ROOT], so a
 * `notifications-changed` event, or a mark here, loads them again.
 */
class NotificationsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : UnreadNotificationCount {
    // Made once, so a screen collecting it again on recomposition doesn't load again after an error.
    override val count: Flow<Int> =
        queryCache
            .observe(NotificationQueries.UNREAD_COUNT) { unreadCount() }
            .map { state -> (state as? LoadState.Content)?.data ?: 0 }
            .distinctUntilChanged()

    /**
     * The newest unread notification; null while there is none, or none known: before it has loaded, when it couldn't,
     * and when everything on the list's first page is read. It has a key of its own, as the list's holds as many pages
     * as its screen shows.
     */
    @OptIn(ExperimentalCoroutinesApi::class)
    val newestUnread: Flow<Notification?> =
        count
            .map { it > 0 }
            .distinctUntilChanged()
            .flatMapLatest { waiting -> if (waiting) loadNewestUnread() else flowOf(null) }
            .distinctUntilChanged()

    private fun loadNewestUnread(): Flow<Notification?> =
        queryCache
            .observe(NotificationQueries.NEWEST_UNREAD) { page(null) }
            .map { state -> (state as? LoadState.Content)?.data?.notifications?.firstOrNull { it.readAt == null } }

    /**
     * The list's first [pages] pages, loaded again whole on each invalidation, so a change keeps the list as
     * long as it was shown. A page after the first that fails ends the list with [NotificationList.olderFailed].
     */
    fun list(pages: () -> Int): Flow<LoadState<NotificationList>> = queryCache.observe(NotificationQueries.LIST) { loadPages(pages()) }

    /** Loads the next page as well, as scrolling to the list's end does. */
    suspend fun refreshList() = queryCache.refresh(NotificationQueries.LIST)

    suspend fun page(cursor: String?): NotificationPage =
        signedInApi
            .api()
            .listNotifications(cursor)
            .body()
            .toPage()

    suspend fun unreadCount(): Int =
        signedInApi
            .api()
            .countUnreadNotifications()
            .body()
            .count
            .toInt()

    /** Marks [id] read, then loads the list and the count again. */
    suspend fun markRead(id: String) {
        signedInApi.api().markNotificationRead(id)
        queryCache.invalidate(NotificationQueries.ROOT)
    }

    /**
     * Marks read every notification up to [until], the newest one shown, so one that came after it stays
     * unread; then loads the list and the count again.
     */
    suspend fun markAllRead(until: Instant) {
        signedInApi.api().markAllNotificationsRead(MarkAllNotificationsReadRequest(until))
        queryCache.invalidate(NotificationQueries.ROOT)
    }

    internal suspend fun loadPages(pages: Int): NotificationList {
        val first = page(null)
        var list = NotificationList(first.notifications, first.nextCursor)
        repeat(pages - 1) {
            val cursor = list.nextCursor ?: return list
            val older =
                try {
                    page(cursor)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    return list.copy(olderFailed = true)
                }
            list = NotificationList(list.notifications + older.notifications, older.nextCursor)
        }
        return list
    }
}
