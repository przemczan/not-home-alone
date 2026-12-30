package com.nothomealone.location.reminders

import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.sharing.YourLocationMode
import kotlin.time.Instant

/**
 * The member's one location switch as their own reminders wait for it
 * (docs/location/decisions/0012-one-location-switch.md).
 */
data class RemindersLocation(
    val mode: YourLocationMode,
    /** The end of the pause, while one lasts. */
    val pausedUntil: Instant?,
    /** Not in a session signed in as a shared device, where the server refuses it, nor until that is known. */
    val mayTurnOn: Boolean,
)

/** Null for a member without the switch, whose reminders have one of their own or none, and until their location loads. */
internal fun remindersLocationOf(
    family: ReminderFamily,
    list: ReminderList?,
): RemindersLocation? =
    family.yourLocation
        ?.takeIf { it.hasSwitch && it.canEdit }
        ?.let { RemindersLocation(it.mode, it.pausedUntil, mayTurnOn = list != null && list.ownLocation.blockedBy == null) }
