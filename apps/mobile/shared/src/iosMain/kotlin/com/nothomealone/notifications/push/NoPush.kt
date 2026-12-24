package com.nothomealone.notifications.push

/** The iOS app has no push (docs/mobile-app/decisions/0033). */
internal object NoPushConnector : PushConnector {
    override val supported: Boolean = false

    override fun distributors(): List<PushDistributor> = emptyList()

    override fun useDistributor(): String? = null

    override fun chooseDistributor(packageName: String) = Unit

    override fun register(vapidPublicKey: String) = Unit

    override fun unregister() = Unit
}

/** With no push there is nothing to allow, so nothing asks. */
internal object NoNotificationPermission : NotificationPermission {
    override val asksMember: Boolean = false

    override fun status(): PermissionStatus = PermissionStatus.Granted

    override suspend fun request(): Boolean = true

    override fun openSettings() = Unit
}
