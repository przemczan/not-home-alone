package com.nothomealone.notifications.push

/** The server's side of push, holding what the phone sent it, as the registrar's and the ask's tests share it. */
internal class FakePushApi : PushApi {
    var serverEndpoint: String? = null
    var sharedDevice = false
    val saved = mutableListOf<PushSubscription>()

    /** Runs while the server answers, as a `401` signing out from the request does. */
    var whileAnswering: suspend () -> Unit = {}

    override suspend fun pushInfo(): PushInfo {
        whileAnswering()
        return PushInfo(VAPID_KEY, sharedDevice, serverEndpoint)
    }

    override suspend fun saveSubscription(subscription: PushSubscription) {
        saved += subscription
        serverEndpoint = subscription.endpoint
    }
}

/** Answers each registration with [answer] at once, as a distributor does through the connector's service. */
internal class FakePushConnector : PushConnector {
    var registrar: PushRegistrar? = null
    var installed = listOf(NTFY)
    var chosen: String? = null
    var answer = FIRST
    val registeredWith = mutableListOf<String>()
    var unregistered = 0

    override fun distributors() = installed

    override fun useDistributor(): String? {
        val current = chosen?.takeIf { saved -> installed.any { it.packageName == saved } } ?: installed.firstOrNull()?.packageName
        chosen = current
        return current
    }

    override fun chooseDistributor(packageName: String) {
        chosen = packageName
    }

    override fun register(vapidPublicKey: String) {
        registeredWith += vapidPublicKey
        registrar?.onNewEndpoint(answer)
    }

    override fun unregister() {
        unregistered++
    }
}

/** Android 13 and later by default, where the member is asked; [asksMember] false is Android 8 to 12. */
internal class FakeNotificationPermission(
    override val asksMember: Boolean = true,
) : NotificationPermission {
    var status = PermissionStatus.Granted
    var allowOnRequest = false
    var requests = 0

    override fun status() = status

    override suspend fun request(): Boolean {
        requests++
        if (allowOnRequest) status = PermissionStatus.Granted
        return allowOnRequest
    }

    override fun openSettings() = Unit
}

internal const val VAPID_KEY = "BHNcG_luRWfsMIh1z2YxTNWlWHSMMciR8C3R1fwCdahG2zrnc3DRUltqtohzsiSRyUWsP7euJMxZ6Agb8lxBcHk"
internal val NTFY = PushDistributor("io.heckel.ntfy", "ntfy", embedded = false)
internal val NEXTPUSH = PushDistributor("org.unifiedpush.distributor.nextpush", "NextPush", embedded = false)
internal val FIRST = PushSubscription("https://ntfy.sh/upAbc?up=1", "BKey1", "auth1")
internal val SECOND = PushSubscription("https://ntfy.sh/upDef?up=1", "BKey2", "auth2")
