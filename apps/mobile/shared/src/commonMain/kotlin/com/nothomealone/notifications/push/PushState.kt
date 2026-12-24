package com.nothomealone.notifications.push

/**
 * Push on this phone, as Settings › Notifications shows it and the permission sheet
 * reads it. The checks run in this order: the session, a shared device, a platform with push, turned off here, a
 * distributor, Android's permission.
 */
sealed interface PushState {
    /** Not known yet, or the registration is on its way: Settings shows its switch waiting. */
    data object Checking : PushState

    /** Pushes reach this phone through [distributor], one of the [distributors] installed. */
    data class Active(
        val distributor: String,
        val distributors: List<PushDistributor>,
    ) : PushState

    /** The member hasn't answered Android's dialog yet, or may still be asked: "Turn on notifications". */
    data object PermissionNeeded : PushState

    /** Android doesn't show the app's notifications, and only its settings can turn them on. */
    data object BlockedByAndroid : PushState

    /** The member turned push off on this phone. */
    data object TurnedOff : PushState

    /** No UnifiedPush distributor is installed, nor an embedded one usable: push needs one, such as ntfy. */
    data object NoDistributor : PushState

    /** The session is on a shared device, where push isn't offered (accounts 0016). */
    data object SharedDevice : PushState

    /** The app has no push on this platform yet: iOS (docs/mobile-app/decisions/0033). */
    data object NotOnThisPlatform : PushState

    /** Signed out, or the distributor refused the registration: nothing to offer until the next start. */
    data object NotAvailable : PushState
}

/**
 * A UnifiedPush distributor the member may pick: an app such as ntfy, by its [packageName] and [label], or
 * the Play build's embedded FCM distributor, which is the app itself.
 */
data class PushDistributor(
    val packageName: String,
    val label: String,
    val embedded: Boolean,
)
