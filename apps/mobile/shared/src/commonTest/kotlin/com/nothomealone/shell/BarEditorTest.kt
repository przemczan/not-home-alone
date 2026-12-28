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
import com.nothomealone.ui.components.SwapLook
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class BarEditorTest {
    private val all = listOf(shopping, calendar, chat, tasks, notes)
    private val saved = mutableListOf<List<String>?>()
    private var save: suspend (List<String>?) -> Unit = { saved += it }
    private val editor = BarEditor { save(it) }

    @Test
    fun theSecondTapSwapsAndTappingTheSameLetsGo() {
        editor.start(all, picks = null)
        assertFalse(editor.tap(NOTES))
        assertEquals(NOTES, editor.picked)
        assertFalse(editor.tap(NOTES))
        assertNull(editor.picked)

        editor.tap(NOTES)
        assertTrue(editor.tap(CHAT))
        assertNull(editor.picked)
        assertEquals(listOf(shopping, calendar, notes), editor.edit?.bar)
        assertEquals(BarChange.Swapped(1, moved = NOTES, other = CHAT, keepsFocus = true), editor.lastChange)
    }

    @Test
    fun doneSavesWhatChangedOnly() =
        runTest {
            editor.start(all, picks = null)
            assertEquals(BarSave.Unneeded, editor.done())
            assertNull(editor.edit)

            editor.start(all, picks = null)
            editor.swap(NOTES, CHAT, keepsFocus = false)
            assertEquals(BarSave.Saved, editor.done())
            assertEquals(listOf<List<String>?>(listOf(SHOPPING_LIST, CALENDAR, NOTES)), saved)
            assertNull(editor.edit)
        }

    @Test
    fun anEditThatCouldNotBeSavedStays() =
        runTest {
            save = { error("offline") }
            editor.start(all, picks = null)
            editor.swap(NOTES, CHAT, keepsFocus = false)

            assertEquals(BarSave.Failed, editor.done())
            assertFalse(editor.saving)
            assertEquals(listOf(shopping, calendar, notes), editor.edit?.bar)
        }

    @Test
    fun nothingMovesWhileItSaves() =
        runTest {
            val answer = CompletableDeferred<Unit>()
            save = { answer.await() }
            editor.start(all, picks = null)
            editor.swap(NOTES, CHAT, keepsFocus = false)
            val edited = editor.edit
            val done = async { editor.done() }
            runCurrent()

            assertTrue(editor.saving)
            assertFalse(editor.swap(TASKS, CALENDAR, keepsFocus = false))
            editor.tap(TASKS)
            editor.useDefault()
            assertNull(editor.picked)
            assertEquals(edited, editor.edit)
            assertNull(editor.done())

            answer.complete(Unit)
            assertEquals(BarSave.Saved, done.await())
        }

    @Test
    fun aModuleThatGoesAwayIsLetGoOfAndOneLeftEndsTheMode() {
        editor.start(all, picks = null)
        editor.tap(NOTES)
        editor.follow(all - notes)
        assertNull(editor.picked)
        assertNotNull(editor.edit)

        editor.follow(listOf(shopping))
        assertNull(editor.edit)
    }

    @Test
    fun looksSayWhatEachTileCanDo() {
        // Notes is picked but away, so Calendar stands in for it.
        val edit = editBar(all - notes, listOf(SHOPPING_LIST, NOTES, CHAT))

        fun looks(
            picked: String? = null,
            lifted: String? = null,
            over: String? = null,
        ) = listOf(SHOPPING_LIST, CALENDAR, TASKS).map { edit.lookOf(it, picked, lifted, over) }

        assertEquals(listOf(SwapLook.CanMove, SwapLook.Kept, SwapLook.CanMove), looks())
        assertEquals(listOf(SwapLook.CanSwap, SwapLook.CanSwap, SwapLook.Picked), looks(picked = TASKS))
        assertEquals(listOf(SwapLook.CanSwap, SwapLook.CanSwap, SwapLook.Left), looks(lifted = TASKS))
        assertEquals(listOf(SwapLook.Under, SwapLook.CanSwap, SwapLook.LeftForOther), looks(lifted = TASKS, over = SHOPPING_LIST))

        val twoInMore = editBar(all, picked = null)
        assertEquals(SwapLook.CannotSwap, twoInMore.lookOf(NOTES, picked = TASKS, lifted = null, over = null))
    }
}
