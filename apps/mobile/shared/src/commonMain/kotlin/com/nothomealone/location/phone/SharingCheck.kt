package com.nothomealone.location.phone

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.notifications.push.PushApi
import kotlinx.coroutines.CancellationException

/** What the phone sends the member's location for beside sharing it with the family; [wire] is the server's name for it. */
enum class PrivatePurpose(
    val wire: String,
) {
    /** The member's own reminders at a place (docs/location/decisions/0011-reminders-at-a-place.md). */
    OwnReminders("own-reminders"),

    /** Telling connections which ticked places the member is at (docs/integrations/decisions/0008-places-for-connections.md). */
    Connections("connections"),
    ;

    companion object {
        /** The purposes [wires] name; one this app doesn't know is ignored. */
        fun of(wires: List<String>): Set<PrivatePurpose> = entries.filter { it.wire in wires }.toSet()
    }
}

/** What the phone sends the member's location for. */
sealed interface PhoneUse {
    /** The member shares: those they chose see it, and [also] use it, which only a server with the one switch says. */
    data class Sharing(
        val also: Set<PrivatePurpose> = emptySet(),
    ) : PhoneUse

    /** Only [purposes], never none, use it: nobody in the family sees it. */
    data class Private(
        val purposes: Set<PrivatePurpose>,
        /** Whether the server has the one location switch, whose texts say "integrations". */
        val oneSwitch: Boolean = false,
    ) : PhoneUse

    companion object {
        /** What the phone sends for as the server says; null when nothing needs the location. */
        fun of(
            sharing: OwnSharing,
            sendFor: Set<PrivatePurpose>,
            oneSwitch: Boolean,
        ): PhoneUse? =
            when {
                sharing == OwnSharing.On -> Sharing(also = if (oneSwitch) sendFor else emptySet())
                sendFor.isNotEmpty() -> Private(sendFor, oneSwitch)
                else -> null
            }
    }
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
 * session signed in as a shared device (accounts 0007), and only while the member shares, or their own reminders or
 * connections need it. On a server with the one location switch nothing does while it is paused or off
 * (docs/location/decisions/0012-one-location-switch.md).
 */
fun interface SharingCheck {
    /** Fails as a load does, such as offline. */
    suspend fun check(): SharingVerdict
}

/**
 * Whether this app can send the phone's location while the member doesn't share, for every [PrivatePurpose]. The one
 * place that tells the platforms apart: the app reports it to the server, and the screens ask it to show the offers
 * and the switches (docs/location/reminders.md#on-an-iphone).
 */
data class SendingWithoutSharing(
    val canSend: Boolean,
)

/**
 * The server's word: the session's `sharedDevice` from `GET /api/v1/notifications/push`, then the member's
 * sharing as [SharingStatus] tells it, which says on whenever the server could, then what to send for while they
 * don't share, answered to the report of what this phone can do ([sending]). A pause it finds goes to
 * [pauseEnd], so sharing starts again when it ends; sharing on or off forgets one.
 */
class ServerSharingCheck(
    private val pushApi: PushApi,
    private val status: SharingStatus,
    private val pauseEnd: PauseEnd,
    private val api: LocationPhoneApi,
    private val sending: SendingWithoutSharing,
) : SharingCheck {
    override suspend fun check(): SharingVerdict {
        if (pushApi.pushInfo().sharedDevice) return SharingVerdict.Stop(StopReason.SharedDevice)
        val loaded = status.load()
        pauseEnd.pausedUntil(loaded.pausedUntil)
        val purposes = reportPhone(whileSharing = loaded.sharing == OwnSharing.On)
        val use = PhoneUse.of(loaded.sharing, purposes, loaded.oneSwitch)
        return when {
            use != null -> SharingVerdict.Send(use)
            loaded.sharing == OwnSharing.Paused -> SharingVerdict.Stop(StopReason.SharingPaused)
            else -> SharingVerdict.Stop(StopReason.SharingOff)
        }
    }

    /** Reports what this phone can do; answers what to send for beside sharing, nothing on a server without any of it. */
    private suspend fun reportPhone(whileSharing: Boolean): Set<PrivatePurpose> =
        try {
            api.setSendingPhone(if (sending.canSend) PrivatePurpose.entries.toSet() else emptySet())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            val refused = (failure as? ApiProblemException)?.problem?.status in REFUSED
            // Sharing doesn't wait for the report, which goes again with the next check.
            if (!refused && !whileSharing) throw failure
            emptySet()
        }

    private companion object {
        /** No edit any more, or a server older than reminders at a place. */
        val REFUSED = setOf(403, 404)
    }
}
