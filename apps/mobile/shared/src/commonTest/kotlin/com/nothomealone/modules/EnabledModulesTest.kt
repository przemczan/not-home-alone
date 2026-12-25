package com.nothomealone.modules

import app.cash.turbine.test
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import kotlinx.coroutines.flow.first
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
    fun showsTheRegisteredEntriesOfTheEnabledModules() =
        runTest {
            val enabled =
                EnabledModules(QueryCache(), { listOf(TestModules.shopping, TestModules.calendar, TestModules.chat) }) {
                    listOf(module(ModuleKeys.CHAT), module(ModuleKeys.SHOPPING_LIST), module(ModuleKeys.NOTES))
                }

            enabled.entries.test {
                assertEquals(emptyList(), awaitItem())
                assertEquals(listOf(TestModules.shopping, TestModules.chat), awaitItem())
            }
        }

    @Test
    fun anInvalidationLoadsTheModulesAgain() =
        runTest {
            val cache = QueryCache()
            var calendarOn = true
            val enabled =
                EnabledModules(cache, { listOf(TestModules.shopping, TestModules.calendar) }) {
                    listOf(module(ModuleKeys.SHOPPING_LIST), module(ModuleKeys.CALENDAR, on = calendarOn))
                }

            enabled.entries.test {
                skipItems(1)
                assertEquals(listOf(TestModules.shopping, TestModules.calendar), awaitItem())

                calendarOn = false
                cache.invalidate(ModuleQueries.ENABLED)

                assertSame(TestModules.shopping, awaitItem().single())
            }
        }

    @Test
    fun theLastLoadedModulesAreThereAtOnceUntilSigningOutClearsThem() =
        runTest {
            val cache = QueryCache()
            val enabled = EnabledModules(cache, { listOf(TestModules.shopping) }) { listOf(module(ModuleKeys.SHOPPING_LIST)) }
            assertEquals(LoadState.Loading, enabled.currentLoaded)

            enabled.entries.first { it.isNotEmpty() }
            assertEquals(listOf(TestModules.shopping), enabled.currentEntries)

            cache.clear()
            assertEquals(LoadState.Loading, enabled.currentLoaded)
            assertEquals(emptyList(), enabled.currentEntries)
        }

    @Test
    fun aPermissionOnceKnownIsNeverNoneWhileTheModulesLoad() =
        runTest {
            val enabled = EnabledModules(QueryCache(), { emptyList() }) { listOf(module(ModuleKeys.NOTES)) }

            assertEquals(ModulePermission.Edit, enabled.permissionOnceKnown(ModuleKeys.NOTES).first())
        }
}
