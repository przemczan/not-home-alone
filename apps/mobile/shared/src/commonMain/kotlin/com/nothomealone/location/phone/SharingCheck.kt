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
 * sharing as [SharingStatus] tells it, which says on whenever the server could.
 */
class ServerSharingCheck(
    private val pushApi: PushApi,
    private val status: SharingStatus,
) : SharingCheck {
    override suspend fun whyNot(): StopReason? {
        if (pushApi.pushInfo().sharedDevice) return StopReason.SharedDevice
        return when (status.load().sharing) {
            OwnSharing.On -> null
            OwnSharing.Paused -> StopReason.SharingPaused
            OwnSharing.Off -> StopReason.SharingOff
        }
    }
}
