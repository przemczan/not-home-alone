package com.nothomealone.location.ui.map

import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_connections_in_use_status
import com.nothomealone.resources.location_phone_connections_stopped_still_in_use
import com.nothomealone.resources.location_phone_connections_stopped_still_known
import com.nothomealone.resources.location_phone_connections_used_status
import com.nothomealone.resources.location_phone_reminders_stopped_still_used
import com.nothomealone.resources.location_phone_reminders_used_status
import org.jetbrains.compose.resources.StringResource

/** What the phone goes on sending for while the member shares with nobody, which nobody in the family sees. */
internal enum class StillUsedFor(
    /** After "Paused until …" or "Not sharing" in the header. */
    val status: StringResource,
    /** What turning sharing off says. */
    val stopped: StringResource,
) {
    OwnReminders(Res.string.location_phone_reminders_used_status, Res.string.location_phone_reminders_stopped_still_used),
    Connections(Res.string.location_phone_connections_used_status, Res.string.location_phone_connections_stopped_still_known),
    Both(Res.string.location_phone_connections_in_use_status, Res.string.location_phone_connections_stopped_still_in_use),
}

/** Null when nothing is known to go on. */
internal fun stillUsedFor(
    reminders: RemindersUiState,
    connections: ConnectionsChoiceUiState,
): StillUsedFor? {
    val forReminders = reminders.sendsFor > 0
    val forConnections = connections.known?.sendsWithoutSharing == true
    return when {
        forReminders && forConnections -> StillUsedFor.Both
        forReminders -> StillUsedFor.OwnReminders
        forConnections -> StillUsedFor.Connections
        else -> null
    }
}
