package com.nothomealone.notifications

import com.nothomealone.api.models.ListNotifications200Response
import com.nothomealone.api.models.ListNotifications200ResponseNotificationsInner
import kotlin.time.Instant

/**
 * A notification the member received (design 3.2). Its title and body are translation keys of [namespace],
 * filled with [params], each a String or a Double (the generated client reads a number as its JSON text);
 * [link] is the web path that opens what it is about.
 */
data class Notification(
    val id: String,
    val namespace: String,
    val titleKey: String,
    val bodyKey: String?,
    val params: Map<String, Any>,
    val link: String?,
    val createdAt: Instant,
    val readAt: Instant?,
)

/** One page of the list, newest first; [nextCursor] loads the next, older one, null after the last. */
data class NotificationPage(
    val notifications: List<Notification>,
    val nextCursor: String?,
)

/**
 * The list as loaded, its pages one after the other. [olderFailed] says the last page asked for
 * couldn't be loaded, so the list ends with "Try again" rather than loading on.
 */
data class NotificationList(
    val notifications: List<Notification>,
    val nextCursor: String?,
    val olderFailed: Boolean = false,
) {
    val hasOlder: Boolean get() = nextCursor != null
}

internal fun ListNotifications200Response.toPage(): NotificationPage =
    NotificationPage(notifications = notifications.map { it.toNotification() }, nextCursor = nextCursor)

internal fun ListNotifications200ResponseNotificationsInner.toNotification(): Notification =
    Notification(
        id = id,
        namespace = namespace,
        titleKey = titleKey,
        bodyKey = bodyKey,
        params = params.mapNotNull { (name, value) -> value.actualInstance?.let { name to it } }.toMap(),
        link = link,
        createdAt = createdAt,
        readAt = readAt,
    )
