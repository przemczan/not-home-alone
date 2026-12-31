package com.nothomealone.notifications.push

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** A tap on a shown push: the in-app notification's [id] and the [link] it opens. */
data class NotificationTap(
    val id: String,
    val link: String,
    /** The push's [PushPayload.action]; a push with one is no in-app notification, so [id] marks nothing read. */
    val action: String? = null,
)

/**
 * The tap the app was opened with, which waits here until the signed-in shell opens it: the activity
 * delivers it, and the shell takes it once it knows the modules switched on. Like the share inbox, it waits
 * through a sign-in.
 */
class NotificationTaps {
    private val tap = MutableStateFlow<NotificationTap?>(null)

    val pending: StateFlow<NotificationTap?> = tap.asStateFlow()

    /** A new tap, which replaces one still waiting. */
    fun deliver(tap: NotificationTap) {
        this.tap.value = tap
    }

    /** Drops the tap still waiting, as when the member it was for signs out. */
    fun drop() {
        tap.value = null
    }

    /** Takes [tap] once it is opened, unless a newer one came meanwhile. */
    fun opened(tap: NotificationTap) {
        this.tap.compareAndSet(tap, null)
    }
}
