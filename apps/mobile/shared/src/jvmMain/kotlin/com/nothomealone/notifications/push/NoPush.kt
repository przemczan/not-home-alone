package com.nothomealone.notifications.push

/** The desktop JVM runs the tests only: it has no distributor, so push there is never registered. */
internal object NoPushConnector : PushConnector {
    override fun distributors(): List<PushDistributor> = emptyList()

    override fun useDistributor(): String? = null

    override fun chooseDistributor(packageName: String) = Unit

    override fun register(vapidPublicKey: String) = Unit

    override fun unregister() = Unit
}

/** Notifications are on, as on Android 8 to 12, so nothing asks. */
internal object NoNotificationPermission : NotificationPermission {
    override val asksMember: Boolean = false

    override fun status(): PermissionStatus = PermissionStatus.Granted

    override suspend fun request(): Boolean = true

    override fun openSettings() = Unit
}
