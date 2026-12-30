package com.nothomealone.location.sharing

import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.data.OwnLocationBlock
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.turnon.LocationUses
import com.nothomealone.location.turnon.toldWhileOn

/**
 * The one location switch of a member who has it ([YourSharing.hasSwitch]) and may edit, with what it is about beside the
 * people who see them (docs/location/decisions/0012-one-location-switch.md).
 */
internal data class OwnSwitch(
    val mode: YourLocationMode,
    /** Someone sees the member while it is on. */
    val someoneSees: Boolean,
    /** What needs the location while it is on, and waits while it isn't. */
    val uses: LocationUses = LocationUses(),
    /** The same if nobody saw the member: an older yes to integrations needs someone to. */
    val usesUnseen: LocationUses = LocationUses(),
    /** Not in a session signed in as a shared device, where the server refuses it. */
    val mayTurnOn: Boolean = true,
    private val phoneAllows: Boolean = true,
) {
    /** On, but this phone doesn't let the app use the location. On a shared device it never sends, so there is nothing to allow. */
    val notAllowed: Boolean get() = mode == YourLocationMode.On && mayTurnOn && !phoneAllows

    val onWithNobody: Boolean get() = mode == YourLocationMode.On && !someoneSees

    /** Turning everyone off under "Who sees you" would leave all else working. */
    val hidingLeavesTheRest: Boolean get() = someoneSees && usesUnseen.any && usesUnseen == uses
}

/** Null for a member without the switch. What isn't loaded yet counts as not using the location. */
internal fun ownSwitchOf(
    sharing: YourSharing,
    reminders: RemindersUiState,
    connections: ConnectionsChoiceUiState,
    phoneAllows: Boolean,
): OwnSwitch? {
    if (!sharing.hasSwitch || !sharing.canEdit) return null
    val someoneSees = sharing.seeing.isNotEmpty()

    fun usesWhen(seen: Boolean) = LocationUses(reminders.needingLocation, integrations = connections.known?.toldWhileOn(seen) == true)
    return OwnSwitch(
        mode = sharing.mode,
        someoneSees = someoneSees,
        uses = usesWhen(someoneSees),
        usesUnseen = usesWhen(seen = false),
        mayTurnOn = reminders.list?.ownLocation?.blockedBy != OwnLocationBlock.SharedDevice,
        phoneAllows = phoneAllows,
    )
}
