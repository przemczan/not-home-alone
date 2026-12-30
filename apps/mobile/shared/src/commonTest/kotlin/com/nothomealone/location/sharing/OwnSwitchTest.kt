package com.nothomealone.location.sharing

import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates
import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.sendingForOwnReminders
import com.nothomealone.location.turnon.LocationUses
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull

/** docs/location/decisions/0012-one-location-switch.md */
class OwnSwitchTest {
    private val on = LocationStates.annasSharing.copy(location = LocationSwitch.On)

    private fun switchOf(
        settings: SharingSettings,
        reminders: RemindersUiState = RemindersUiState(),
        canEdit: Boolean = true,
    ): OwnSwitch? {
        val others = LocationStates.family.filter { it.id != "m1" }
        // An older yes, which needs someone to see the member.
        val choice = LocationStates.annaKnown.copy(withoutSharing = false)
        return ownSwitchOf(
            YourSharing(LocationStates.annaSignedIn, settings, others, canEdit, LocationStates.NOW),
            reminders,
            ConnectionsChoiceUiState(LoadState.Content(choice, LocationStates.LOADED_AT)),
            phoneAllows = true,
        )
    }

    @Test
    fun anOlderYesStopsWithTheLastPersonSoHidingFromTheFamilyIsNotOffered() {
        val switch = assertNotNull(switchOf(on, sendingForOwnReminders))

        assertEquals(LocationUses(reminders = 1, integrations = true), switch.uses)
        assertEquals(LocationUses(reminders = 1), switch.usesUnseen)
        assertFalse(switch.hidingLeavesTheRest)
    }

    @Test
    fun anOlderServerAndAMemberWhoOnlyLooksHaveNone() {
        assertNull(switchOf(LocationStates.annasSharing))
        assertNull(switchOf(on, canEdit = false))
    }
}
