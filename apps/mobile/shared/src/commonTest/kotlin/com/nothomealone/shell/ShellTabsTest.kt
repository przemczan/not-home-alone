package com.nothomealone.shell

import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TestModules.calendar
import com.nothomealone.modules.TestModules.chat
import com.nothomealone.modules.TestModules.notes
import com.nothomealone.modules.TestModules.shopping
import com.nothomealone.modules.TestModules.tasks
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class ShellTabsTest {
    private val all = listOf(notes, chat, tasks, shopping, calendar)

    @Test
    fun aMemberWhoNeverChoseHasShoppingCalendarAndChat() {
        val tabs = shellTabs(all)

        assertEquals(listOf(shopping, calendar, chat), tabs.bar)
        assertEquals(listOf(tasks, notes), tabs.more)
        assertTrue(tabs.hasMore)
    }

    @Test
    fun theBarHasThePicksInTheirOrderAndMoreTheOthersInTheAppsOrder() {
        val tabs = shellTabs(all, picked = listOf(ModuleKeys.NOTES, ModuleKeys.CHAT, ModuleKeys.SHOPPING_LIST))

        assertEquals(listOf(notes, chat, shopping), tabs.bar)
        assertEquals(listOf(calendar, tasks), tabs.more)
    }

    @Test
    fun theFirstModuleNotPickedStandsInWhereAPickIsAwayUntilItIsBack() {
        val picked = listOf(ModuleKeys.NOTES, ModuleKeys.TASKS, ModuleKeys.CHAT)

        assertEquals(listOf(notes, shopping, chat), shellTabs(all - tasks, picked).bar)
        assertEquals(listOf(notes, tasks, chat), shellTabs(all, picked).bar)
    }

    @Test
    fun theDefaultPicksAreFilledInTheSameWay() {
        val tabs = shellTabs(all - calendar)

        assertEquals(listOf(shopping, tasks, chat), tabs.bar)
        assertEquals(listOf(notes), tabs.more)
    }

    @Test
    fun aModuleThisVersionDoesNotKnowAndAPlaceWithNoPickAreFilledToo() {
        assertEquals(listOf(shopping, notes, calendar), shellTabs(all, listOf("pets", ModuleKeys.NOTES)).bar)
    }

    @Test
    fun aPlaceIsNotDrawnWithNoModuleLeftForIt() {
        val few = shellTabs(listOf(tasks, chat))

        assertEquals(listOf(tasks, chat), few.bar)
        assertFalse(few.hasMore)
        assertEquals(emptyList(), shellTabs(emptyList()).bar)
    }

    @Test
    fun settingsKeepsMoreWithNoModuleInIt() {
        val few = shellTabs(listOf(chat, shopping), hasSettings = true)

        assertEquals(emptyList(), few.more)
        assertTrue(few.hasMore)
    }
}
