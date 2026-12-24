package com.nothomealone.notifications.push

/** A registration's endpoint and its RFC 8291 keys, as `PUT /api/v1/notifications/push/subscription` takes them. */
data class PushSubscription(
    val endpoint: String,
    /** The phone's P-256 public key, base64url. */
    val p256dh: String,
    /** The authentication secret, base64url. */
    val auth: String,
)

/** What `GET /api/v1/notifications/push` says about this session. */
data class PushInfo(
    /** The server's VAPID public key, base64url, which the distributor registers with. */
    val vapidPublicKey: String,
    val sharedDevice: Boolean,
    /** The endpoint the server holds for this session; null with none. */
    val endpoint: String?,
)

/** The server's side of push for the signed-in session (docs/notifications/spec.md#the-mobile-apps-push). */
interface PushApi {
    suspend fun pushInfo(): PushInfo

    suspend fun saveSubscription(subscription: PushSubscription)

    /** Forgets the endpoint held for this session, if any. */
    suspend fun deleteSubscription()
}

/**
 * The UnifiedPush connector on the phone. A registration answers later, through the connector's service,
 * which calls [PushRegistrar.onNewEndpoint], [PushRegistrar.onRegistrationFailed] or
 * [PushRegistrar.onUnregistered].
 */
interface PushConnector {
    /** Whether the app has push on this platform; false on iOS, where nothing else here is called but [unregister]. */
    val supported: Boolean get() = true

    /** The distributors installed and usable now, the embedded one included when it can work. */
    fun distributors(): List<PushDistributor>

    /**
     * The distributor in use: the one saved while it is still installed, else the member's default or only
     * installed one, else the embedded one, which it saves; null when there is none.
     */
    fun useDistributor(): String?

    /** Makes [packageName], one of [distributors], the distributor in use, dropping the registration at the old one. */
    fun chooseDistributor(packageName: String)

    /** Asks the distributor in use for an endpoint for the server's [vapidPublicKey]. */
    fun register(vapidPublicKey: String)

    /** Drops the registration at the distributor, and the keys with it. */
    fun unregister()
}

/** Android's permission to show the app's notifications. */
interface NotificationPermission {
    /** Whether Android asks the member for it, from Android 13; before, it is on unless turned off in settings. */
    val asksMember: Boolean

    fun status(): PermissionStatus

    /** Shows Android's dialog, from the activity on screen; true when the member allowed. */
    suspend fun request(): Boolean

    /** Opens the app's notification page in Android's settings. */
    fun openSettings()
}

enum class PermissionStatus {
    Granted,

    /** Android's dialog may still be shown. */
    CanAsk,

    /** Only Android's settings can turn notifications on now. */
    Blocked,
}
