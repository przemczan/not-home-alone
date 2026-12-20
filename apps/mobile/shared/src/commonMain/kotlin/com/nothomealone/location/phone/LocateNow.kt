package com.nothomealone.location.phone

import com.nothomealone.notifications.push.ActionChannel
import com.nothomealone.notifications.push.PushActionHandler
import com.nothomealone.notifications.push.PushPayload
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_locate_channel
import com.nothomealone.resources.location_phone_locate_channel_description
import org.jetbrains.compose.resources.getString
import kotlin.time.Clock

/**
 * "Locate now" on this phone (docs/location/decisions/0007-live-position-and-locate-now.md, docs/location/android.md#locate-now):
 * the push with `action: "locate"` is shown in a silent channel of its own, then [onPush] takes one of three paths:
 *
 * - **the service runs:** [LiveRequests.locateNow] switches it to live mode;
 * - **it doesn't, and the member granted background location:** the service starts for "locate now" alone,
 *   live, and stops once live mode ends unless the server says the member shares ([SharingSession.run]);
 * - **otherwise, or Android refuses that start from the background:** nothing until the member taps the
 *   notification, which opens the app, and [onTap] starts the service from the foreground.
 *
 * Each step goes to the [LocationJournal] as a [JournalEvent.Locate], so a real phone's log says which path a
 * push took (docs/location/measuring.md#testing-locate-now).
 */
class LocateNow(
    private val liveRequests: LiveRequests,
    private val service: LocationServiceControl,
    private val background: BackgroundLocationPermission,
    private val journal: LocationJournal,
    private val clock: Clock,
    private val channelTexts: suspend () -> Pair<String, String> = {
        getString(Res.string.location_phone_locate_channel) to getString(Res.string.location_phone_locate_channel_description)
    },
) : PushActionHandler {
    override val action: String = PushPayload.ACTION_LOCATE

    override suspend fun channel(): ActionChannel {
        val (name, description) = channelTexts()
        return ActionChannel(id = CHANNEL, name = name, description = description)
    }

    override fun onPush(delivery: String) {
        log("push received ($delivery)")
        // Asked first, so a service that starts now goes live too.
        liveRequests.locateNow()
        when {
            service.running.value -> {
                log("service running, live mode")
            }

            !background.granted() -> {
                log("no background permission, waiting for a tap")
            }

            else -> {
                when (val start = service.startToLocate()) {
                    ServiceStart.Started -> log("service started from the push")
                    ServiceStart.AlreadyRunning -> log("service running, live mode")
                    is ServiceStart.Refused -> log("start refused (${start.why}), waiting for a tap")
                }
            }
        }
    }

    override fun onTap() {
        log("notification tapped")
        // Asked again: the tap may come long after the push.
        liveRequests.locateNow()
        when (val start = service.startToLocate()) {
            ServiceStart.Started -> log("started from the tap")
            ServiceStart.AlreadyRunning -> log("service running, live mode")
            is ServiceStart.Refused -> log("start refused from the tap (${start.why})")
        }
    }

    private fun log(step: String) = journal.record(JournalEvent.Locate(clock.now(), step))

    private companion object {
        /** The channel's id; the notification presenter puts it under its own prefix. */
        const val CHANNEL = "location.locate"
    }
}
