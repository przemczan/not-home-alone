package com.nothomealone.shell

import com.nothomealone.modules.TestModules
import com.nothomealone.tasks.rewards.RewardsModuleEntry
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ShellTabsTest {
    @Test
    fun everyModuleOnPutsTasksAndNotesInMore() {
        val tabs = shellTabs(listOf(TestModules.notes, TestModules.chat, TestModules.tasks, TestModules.shopping, TestModules.calendar))

        assertEquals(listOf(TestModules.shopping, TestModules.calendar, TestModules.chat), tabs.bar)
        assertEquals(listOf(TestModules.tasks, TestModules.notes), tabs.more)
        assertTrue(tabs.hasMore)
    }

    @Test
    fun fourDestinationsAreAllTabs() {
        val tabs = shellTabs(listOf(TestModules.tasks, TestModules.chat, TestModules.shopping))

        assertEquals(listOf(TestModules.shopping, TestModules.chat, TestModules.tasks), tabs.bar)
        assertFalse(tabs.hasMore)
    }

    @Test
    fun fiveDestinationsWithFewBarModulesStillHaveMore() {
        val tabs = shellTabs(listOf(TestModules.tasks, TestModules.notes, TestModules.chat, TestModules.shopping))

        assertEquals(listOf(TestModules.shopping, TestModules.chat), tabs.bar)
        assertEquals(listOf(TestModules.tasks, TestModules.notes), tabs.more)
    }

    @Test
    fun aModuleWithNoTabIsNeitherATabNorInMore() {
        val rewards = RewardsModuleEntry()

        val few = shellTabs(listOf(TestModules.tasks, rewards, TestModules.chat, TestModules.shopping))
        assertEquals(listOf(TestModules.shopping, TestModules.chat, TestModules.tasks), few.bar)
        assertFalse(few.hasMore)

        val every =
            shellTabs(listOf(TestModules.notes, rewards, TestModules.chat, TestModules.tasks, TestModules.shopping, TestModules.calendar))
        assertEquals(listOf(TestModules.shopping, TestModules.calendar, TestModules.chat), every.bar)
        assertEquals(listOf(TestModules.tasks, TestModules.notes), every.more)
    }

    @Test
    fun settingsKeepsMoreWithFewModulesAndNoOverflow() {
        val few = shellTabs(listOf(TestModules.tasks, TestModules.chat, TestModules.shopping), hasSettings = true)
        assertEquals(listOf(TestModules.shopping, TestModules.chat, TestModules.tasks), few.bar)
        assertEquals(emptyList(), few.more)
        assertTrue(few.hasMore)

        val none = shellTabs(emptyList(), hasSettings = true)
        assertTrue(none.hasMore)
    }

    @Test
    fun settingsKeepsTheBarWithinFiveSlots() {
        val all = listOf(TestModules.notes, TestModules.chat, TestModules.tasks, TestModules.shopping, TestModules.calendar)
        val tabs = shellTabs(all, hasSettings = true)

        // Today + 3 modules + More.
        assertEquals(3, tabs.bar.size)
        assertEquals(listOf(TestModules.tasks, TestModules.notes), tabs.more)
    }

    @Test
    fun noModulesLeavesTodayAlone() {
        val tabs = shellTabs(emptyList())

        assertEquals(emptyList(), tabs.bar)
        assertFalse(tabs.hasMore)
    }
}
