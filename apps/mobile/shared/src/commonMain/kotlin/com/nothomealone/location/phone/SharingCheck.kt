package com.nothomealone.location.phone

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.notifications.push.PushApi
import kotlinx.coroutines.CancellationException

/** What the phone sends the member's location for (docs/location/decisions/0011-reminders-at-a-place.md). */
enum class PhoneUse {
    /** The member shares: those they chose see it. */
    Sharing,

    /** Only the member's own reminders at a place use it: nobody else sees it. */
    OwnReminders,
}

/** What the [SharingCheck] says the phone does now. */
sealed interface SharingVerdict {
    data class Send(
        val use: PhoneUse,
    ) : SharingVerdict

    data class Stop(
        val reason: StopReason,
    ) : SharingVerdict
}

/**
 * Whether this phone may send now, and what for (docs/location/android.md#the-location-service): never in a
 * session signed in as a shared device (accounts 0007), and only while the member shares or their own reminders
 * need it.
 */
fun interface SharingCheck {
    /** Fails as a load does, such as offline. */
    suspend fun check(): SharingVerdict
}

/**
 * Whether this app can send the phone's location for the member's own reminders while they don't share. The one
 * place that tells the platforms apart: the app reports it to the server, and the screens ask it to show the offer
 * and the switch (docs/location/reminders.md#for-the-ios-app).
 */
data class OwnReminderSending(
    val canSend: Boolean,
)

/**
 * The server's word: the session's `sharedDevice` from `GET /api/v1/notifications/push`, then the member's
 * sharing as [SharingStatus] tells it, which says on whenever the server could, then whether to send for their own
 * reminders, answered to the report of what this phone can do ([ownReminders]). A pause it finds goes to
 * [pauseEnd], so sharing starts again when it ends; sharing on or off forgets one.
 */
class ServerSharingCheck(
    private val pushApi: PushApi,
    private val status: SharingStatus,
    private val pauseEnd: PauseEnd,
    private val api: LocationPhoneApi,
    private val ownReminders: OwnReminderSending,
) : SharingCheck {
    override suspend fun check(): SharingVerdict {
        if (pushApi.pushInfo().sharedDevice) return SharingVerdict.Stop(StopReason.SharedDevice)
        val loaded = status.load()
        pauseEnd.pausedUntil(loaded.pausedUntil)
        val forOwnReminders = reportPhone(whileSharing = loaded.sharing == OwnSharing.On)
        return when {
            loaded.sharing == OwnSharing.On -> SharingVerdict.Send(PhoneUse.Sharing)
            forOwnReminders -> SharingVerdict.Send(PhoneUse.OwnReminders)
            loaded.sharing == OwnSharing.Paused -> SharingVerdict.Stop(StopReason.SharingPaused)
            else -> SharingVerdict.Stop(StopReason.SharingOff)
        }
    }

    /** Reports what this phone can do; answers whether to send for own reminders, never on a server without them. */
    private suspend fun reportPhone(whileSharing: Boolean): Boolean =
        try {
            api.setReminderPhone(ownReminders.canSend)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            val refused = (failure as? ApiProblemException)?.problem?.status in REFUSED
            // Sharing doesn't wait for the report, which goes again with the next check.
            if (!refused && !whileSharing) throw failure
            false
        }

    private companion object {
        /** No edit any more, or a server older than reminders at a place. */
        val REFUSED = setOf(403, 404)
    }
}
