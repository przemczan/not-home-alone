package com.nothomealone.settings

import com.nothomealone.live.LiveProtocol
import kotlin.test.Test
import kotlin.test.assertEquals

class SettingsScreenEntryTest {
    @Test
    fun aModuleSwitchedOrAPermissionChangedLoadsTheNotificationTypesAgain() {
        assertEquals(
            mapOf(
                LiveProtocol.MODULE_SWITCHED to setOf(SettingsQueries.NOTIFICATIONS),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(SettingsQueries.NOTIFICATIONS),
            ),
            SettingsScreenEntry.invalidations,
        )
        assertEquals("settings/notifications", SettingsQueries.NOTIFICATIONS)
    }
}
