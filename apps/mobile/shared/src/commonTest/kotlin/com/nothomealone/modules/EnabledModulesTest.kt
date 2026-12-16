package com.nothomealone.modules

import app.cash.turbine.test
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.live.ShoppingListEntry
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertSame

class EnabledModulesTest {
    private fun module(
        key: String?,
        on: Boolean = true,
        permission: Permission = Permission.edit,
    ) = ListModules200ResponseModulesInner(key = key, on = on, requires = emptyList(), permission = permission)

    @Test
    fun keepsTheModulesThatAreOnWithAPermissionOtherThanNone() {
        val modules =
            listOf(
                module(ModuleKeys.SHOPPING_LIST),
                module(ModuleKeys.CALENDAR, permission = Permission.view),
                module(ModuleKeys.CHAT, on = false),
                module(ModuleKeys.TASKS, permission = Permission.none),
                module(null),
            )

        assertEquals(setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR), enabledModuleKeys(modules))
    }

    @Test
    fun aModulesOwnEntryReplacesItsPlaceholder() {
        val enabled =
            EnabledModules(QueryCache(), { listOf(ShoppingListComingSoon, CalendarComingSoon, ShoppingListEntry) }) { emptyList() }

        assertEquals(listOf(ShoppingListEntry, CalendarComingSoon), enabled.registered)
    }

    @Test
    fun showsTheRegisteredEntriesOfTheEnabledModules() =
        runTest {
            val enabled =
                EnabledModules(QueryCache(), { listOf(ShoppingListComingSoon, CalendarComingSoon, ChatComingSoon) }) {
                    listOf(module(ModuleKeys.CHAT), module(ModuleKeys.SHOPPING_LIST), module(ModuleKeys.NOTES))
                }

            enabled.entries.test {
                assertEquals(emptyList(), awaitItem())
                assertEquals(listOf(ShoppingListComingSoon, ChatComingSoon), awaitItem())
            }
        }

    @Test
    fun anInvalidationLoadsTheModulesAgain() =
        runTest {
            val cache = QueryCache()
            var calendarOn = true
            val enabled =
                EnabledModules(cache, { listOf(ShoppingListComingSoon, CalendarComingSoon) }) {
                    listOf(module(ModuleKeys.SHOPPING_LIST), module(ModuleKeys.CALENDAR, on = calendarOn))
                }

            enabled.entries.test {
                skipItems(1)
                assertEquals(listOf(ShoppingListComingSoon, CalendarComingSoon), awaitItem())

                calendarOn = false
                cache.invalidate(ModuleQueries.ENABLED)

                assertSame(ShoppingListComingSoon, awaitItem().single())
            }
        }
}
