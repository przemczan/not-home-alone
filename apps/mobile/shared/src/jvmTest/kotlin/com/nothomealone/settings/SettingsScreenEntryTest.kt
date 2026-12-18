package com.nothomealone.settings

import com.nothomealone.admin.data.AdminQueries
import com.nothomealone.live.LiveProtocol
import kotlin.test.Test
import kotlin.test.assertEquals

class SettingsScreenEntryTest {
    @Test
    fun aModuleSwitchedOrAPermissionChangedLoadsTheNotificationTypesAndTheAdminScreensAgain() {
        assertEquals(
            mapOf(
                LiveProtocol.MODULE_SWITCHED to setOf(SettingsQueries.NOTIFICATIONS, AdminQueries.MODULES),
                LiveProtocol.PERMISSIONS_CHANGED to setOf(SettingsQueries.NOTIFICATIONS, AdminQueries.PERMISSIONS),
            ),
            SettingsScreenEntry.invalidations,
        )
        assertEquals("settings/notifications", SettingsQueries.NOTIFICATIONS)
    }
}
