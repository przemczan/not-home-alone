package com.nothomealone.shell

import com.nothomealone.modules.CalendarComingSoon
import com.nothomealone.modules.ChatComingSoon
import com.nothomealone.modules.ComingSoonModule
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.NotesComingSoon
import com.nothomealone.modules.ShoppingListComingSoon
import com.nothomealone.modules.TabPlace
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.tasks_name
import com.nothomealone.tasks.rewards.RewardsModuleEntry
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ShellTabsTest {
    @Test
    fun everyModuleOnPutsTasksAndNotesInMore() {
        val tabs = shellTabs(listOf(NotesComingSoon, ChatComingSoon, TasksComingSoon, ShoppingListComingSoon, CalendarComingSoon))

        assertEquals(listOf(ShoppingListComingSoon, CalendarComingSoon, ChatComingSoon), tabs.bar)
        assertEquals(listOf(TasksComingSoon, NotesComingSoon), tabs.more)
        assertTrue(tabs.hasMore)
    }

    @Test
    fun fourDestinationsAreAllTabs() {
        val tabs = shellTabs(listOf(TasksComingSoon, ChatComingSoon, ShoppingListComingSoon))

        assertEquals(listOf(ShoppingListComingSoon, ChatComingSoon, TasksComingSoon), tabs.bar)
        assertFalse(tabs.hasMore)
    }

    @Test
    fun fiveDestinationsWithFewBarModulesStillHaveMore() {
        val tabs = shellTabs(listOf(TasksComingSoon, NotesComingSoon, ChatComingSoon, ShoppingListComingSoon))

        assertEquals(listOf(ShoppingListComingSoon, ChatComingSoon), tabs.bar)
        assertEquals(listOf(TasksComingSoon, NotesComingSoon), tabs.more)
    }

    @Test
    fun aModuleWithNoTabIsNeitherATabNorInMore() {
        val rewards = RewardsModuleEntry()

        val few = shellTabs(listOf(TasksComingSoon, rewards, ChatComingSoon, ShoppingListComingSoon))
        assertEquals(listOf(ShoppingListComingSoon, ChatComingSoon, TasksComingSoon), few.bar)
        assertFalse(few.hasMore)

        val every = shellTabs(listOf(NotesComingSoon, rewards, ChatComingSoon, TasksComingSoon, ShoppingListComingSoon, CalendarComingSoon))
        assertEquals(listOf(ShoppingListComingSoon, CalendarComingSoon, ChatComingSoon), every.bar)
        assertEquals(listOf(TasksComingSoon, NotesComingSoon), every.more)
    }

    @Test
    fun settingsKeepsMoreWithFewModulesAndNoOverflow() {
        val few = shellTabs(listOf(TasksComingSoon, ChatComingSoon, ShoppingListComingSoon), hasSettings = true)
        assertEquals(listOf(ShoppingListComingSoon, ChatComingSoon, TasksComingSoon), few.bar)
        assertEquals(emptyList(), few.more)
        assertTrue(few.hasMore)

        val none = shellTabs(emptyList(), hasSettings = true)
        assertTrue(none.hasMore)
    }

    @Test
    fun settingsKeepsTheBarWithinFiveSlots() {
        val all = listOf(NotesComingSoon, ChatComingSoon, TasksComingSoon, ShoppingListComingSoon, CalendarComingSoon)
        val tabs = shellTabs(all, hasSettings = true)

        // Today + 3 modules + More.
        assertEquals(3, tabs.bar.size)
        assertEquals(listOf(TasksComingSoon, NotesComingSoon), tabs.more)
    }

    @Test
    fun noModulesLeavesTodayAlone() {
        val tabs = shellTabs(emptyList())

        assertEquals(emptyList(), tabs.bar)
        assertFalse(tabs.hasMore)
    }
}

private data object TasksComingSoonRoute

/** Tasks with its real tab, a row of More, as the tabs' tests need it without its Koin-built entry. */
private data object TasksComingSoon : ComingSoonModule(
    key = ModuleKeys.TASKS,
    tab = ModuleTab(Res.string.tasks_name, Res.drawable.ic_list_checks, TabPlace.More, order = 1),
    rootRoute = TasksComingSoonRoute,
    title = Res.string.tasks_name,
)
