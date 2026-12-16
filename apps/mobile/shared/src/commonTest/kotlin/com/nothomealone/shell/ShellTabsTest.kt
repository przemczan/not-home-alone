package com.nothomealone.shell

import com.nothomealone.modules.CalendarComingSoon
import com.nothomealone.modules.ChatComingSoon
import com.nothomealone.modules.NotesComingSoon
import com.nothomealone.modules.ShoppingListComingSoon
import com.nothomealone.modules.TasksComingSoon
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
    fun noModulesLeavesTodayAlone() {
        val tabs = shellTabs(emptyList())

        assertEquals(emptyList(), tabs.bar)
        assertFalse(tabs.hasMore)
    }
}
