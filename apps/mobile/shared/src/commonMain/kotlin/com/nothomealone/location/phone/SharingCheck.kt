package com.nothomealone.location.phone

import com.nothomealone.notifications.push.PushApi

/**
 * Whether this phone may share now (docs/location/android.md#the-location-service): never in a session signed
 * in as a shared device (accounts 0007), and only while the member's sharing is on.
 */
fun interface SharingCheck {
    /** Null when it may share; else why not. Fails as a load does, such as offline. */
    suspend fun whyNot(): StopReason?
}

/**
 * The server's word: the session's `sharedDevice` from `GET /api/v1/notifications/push`, then the member's
 * sharing as [SharingStatus] tells it, which says on whenever the server could. A pause it finds goes to
 * [pauseEnd], so sharing starts again when it ends; sharing on or off forgets one.
 */
class ServerSharingCheck(
    private val pushApi: PushApi,
    private val status: SharingStatus,
    private val pauseEnd: PauseEnd,
) : SharingCheck {
    override suspend fun whyNot(): StopReason? {
        if (pushApi.pushInfo().sharedDevice) return StopReason.SharedDevice
        val loaded = status.load()
        pauseEnd.pausedUntil(loaded.pausedUntil)
        return when (loaded.sharing) {
            OwnSharing.On -> null
            OwnSharing.Paused -> StopReason.SharingPaused
            OwnSharing.Off -> StopReason.SharingOff
        }
    }
}
