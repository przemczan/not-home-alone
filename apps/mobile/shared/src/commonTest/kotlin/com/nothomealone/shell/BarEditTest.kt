package com.nothomealone.shell

import com.nothomealone.modules.ModuleKeys.CALENDAR
import com.nothomealone.modules.ModuleKeys.CHAT
import com.nothomealone.modules.ModuleKeys.NOTES
import com.nothomealone.modules.ModuleKeys.SHOPPING_LIST
import com.nothomealone.modules.ModuleKeys.TASKS
import com.nothomealone.modules.TestModules.calendar
import com.nothomealone.modules.TestModules.chat
import com.nothomealone.modules.TestModules.notes
import com.nothomealone.modules.TestModules.shopping
import com.nothomealone.modules.TestModules.tasks
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class BarEditTest {
    private val all = listOf(shopping, calendar, chat, tasks, notes)

    /** Tasks is picked but away, so Shopping stands in at the middle place. */
    private val picked = listOf(NOTES, TASKS, CHAT)
    private val tasksAway = editBar(all - tasks, picked)

    @Test
    fun aTileFromMoreTradesPlacesWithTheOneItIsPutOn() {
        val edit = editBar(all, picked = null).swap(NOTES, CALENDAR)

        assertEquals(listOf(shopping, notes, chat), edit.bar)
        assertEquals(listOf(tasks, calendar), edit.more)
        assertEquals(listOf(SHOPPING_LIST, NOTES, CHAT), edit.picks)
        assertTrue(edit.hasChanges)
    }

    @Test
    fun swappingBackLeavesNothingToSave() {
        val edit = editBar(all, picked = null).swap(SHOPPING_LIST, CHAT).swap(SHOPPING_LIST, CHAT)

        assertNull(edit.picks)
        assertFalse(edit.hasChanges)
    }

    @Test
    fun onlyTwoShownModulesWithOneInTheBarCanSwap() {
        val edit = editBar(all, picked = null)

        assertTrue(edit.canSwap(TASKS, CHAT))
        assertFalse(edit.canSwap(TASKS, NOTES))
        assertFalse(edit.canSwap(CHAT, CHAT))
        assertFalse(edit.canSwap(CHAT, "pets"))
        assertEquals(edit.more, edit.swap(TASKS, NOTES).more)
    }

    @Test
    fun aPlaceLeftAloneStaysKeptForItsPickThatIsAway() {
        val edit = tasksAway.swap(CALENDAR, NOTES)

        assertEquals(listOf(calendar, shopping, chat), edit.bar)
        assertEquals(listOf(CALENDAR, TASKS, CHAT), edit.picks)
        assertEquals(TASKS, edit.keptFor(SHOPPING_LIST))
        assertNull(edit.keptFor(CALENDAR))
    }

    @Test
    fun aPlaceThatShowsAnotherModuleGivesItsPickUp() {
        assertEquals(listOf(NOTES, CALENDAR, CHAT), tasksAway.swap(CALENDAR, SHOPPING_LIST).picks)

        val swapped = tasksAway.swap(NOTES, SHOPPING_LIST)
        assertEquals(listOf(SHOPPING_LIST, NOTES, CHAT), swapped.picks)
        assertNull(swapped.keptFor(NOTES))
    }

    @Test
    fun aMemberWhoNeverChosePicksTheBarAsTheyLeaveIt() {
        val edit = editBar(all - calendar, picked = null).swap(NOTES, CHAT)

        assertEquals(listOf(SHOPPING_LIST, TASKS, NOTES), edit.picks)
        assertNull(edit.keptFor(TASKS))
    }

    @Test
    fun whatIsSavedAlwaysLaysOutTheBarAsItWasLeft() {
        val keys = all.map { it.key }
        val someTwoAway = listOf(listOf(NOTES, TASKS, CHAT), listOf(TASKS, "pets", NOTES), listOf(NOTES), listOf("pets", "birds"), null)
        for (picks in someTwoAway) {
            for (open in listOf(all, all - tasks, all - tasks - notes, listOf(shopping, chat))) {
                for (one in keys) {
                    for (other in keys) {
                        val edit = editBar(open, picks).swap(one, other).swap(other, CHAT)
                        assertEquals(edit.bar, shellTabs(open, edit.picks).bar, "$picks with $open open, $one and $other swapped")
                    }
                }
            }
        }
    }

    @Test
    fun theDefaultBarClearsThePicks() {
        val edit = editBar(all, picked).useDefault()

        assertEquals(listOf(shopping, calendar, chat), edit.bar)
        assertNull(edit.picks)
        assertTrue(edit.hasChanges)
        assertFalse(editBar(all, picked = null).swap(NOTES, CHAT).useDefault().hasChanges)
    }

    @Test
    fun aModuleThatGoesOrComesBackMeanwhileKeepsWhatTheMemberChanged() {
        val changed = editBar(all, picked).swap(SHOPPING_LIST, NOTES)

        val without = changed.withOpen(all - tasks)
        assertEquals(listOf(shopping, calendar, chat), without.bar)
        assertEquals(TASKS, without.keptFor(CALENDAR))
        assertEquals(listOf(shopping, tasks, chat), without.withOpen(all).bar)
        assertEquals(changed.picks, without.withOpen(all).picks)
        assertFalse(editBar(all, picked).withOpen(all - tasks).hasChanges)
    }

    @Test
    fun theBarCanBeEditedFromTwoModulesUp() {
        assertFalse(shellTabs(listOf(chat)).canEditBar)
        assertTrue(shellTabs(listOf(chat, tasks)).canEditBar)
    }
}
