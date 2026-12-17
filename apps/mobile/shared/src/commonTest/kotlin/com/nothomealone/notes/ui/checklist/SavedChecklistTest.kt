package com.nothomealone.notes.ui.checklist

import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.data.ChecklistItem
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class SavedChecklistTest {
    private val skiPasses = ChecklistItem("i1", "n1", "Ski passes, printed", indent = 0, tickedBy = "m1")
    private val boardGames = ChecklistItem("i2", "n1", "Board games", indent = 0, tickedBy = null)
    private val dobble = ChecklistItem("i3", "n1", "Dobble", indent = 1, tickedBy = null)
    private val repository = FakeNotesRepository(checklist = listOf(skiPasses, boardGames, dobble))

    private fun TestScope.checklist() = SavedChecklist("n1", repository, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

    private suspend fun SavedChecklist.loaded(): List<ChecklistItem> = (items.first() as LoadState.Content).data

    @Test
    fun ticksAndUnticks() =
        runTest {
            val checklist = checklist()

            checklist.setTicked(boardGames, ticked = true)
            checklist.setTicked(skiPasses, ticked = false)

            assertEquals(listOf("tickChecklistItem i2 true", "tickChecklistItem i1 false"), repository.calls)
            assertEquals(listOf(false, true, false), checklist.loaded().map { it.ticked })
        }

    @Test
    fun aTickAlreadyThereSendsNothing() =
        runTest {
            checklist().setTicked(skiPasses, ticked = true)

            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun addsAfterAnItemOrLast() =
        runTest {
            val checklist = checklist()
            val added = mutableListOf<String>()

            checklist.add(" Uno ", indent = 1, afterItemId = "i3", onAdded = { added += it.id })
            checklist.add("Sledge for Ola", indent = 0, afterItemId = null)
            checklist.add("   ", indent = 0, afterItemId = null)

            assertEquals(listOf("addChecklistItem n1 Uno 1 i3", "addChecklistItem n1 Sledge for Ola 0 null"), repository.calls)
            assertEquals(listOf("added-1"), added)
            assertEquals(listOf("i1", "i2", "i3", "added-1", "added-2"), checklist.loaded().map { it.id })
        }

    @Test
    fun changesTheTextTrimmedAndKeepsAnEmptiedItem() =
        runTest {
            val checklist = checklist()

            checklist.changeText(boardGames, " Board games for the car ")
            checklist.changeText(dobble, "Dobble")
            checklist.changeText(dobble, "  ")

            assertEquals(listOf("changeChecklistItem i2 Board games for the car null"), repository.calls)
        }

    @Test
    fun indentsAndOutdentsWithinOneLevel() =
        runTest {
            val checklist = checklist()

            checklist.setIndent(boardGames, 1)
            checklist.setIndent(dobble, 0)
            checklist.setIndent(skiPasses, 2)

            assertEquals(
                listOf("changeChecklistItem i2 null 1", "changeChecklistItem i3 null 0", "changeChecklistItem i1 null 1"),
                repository.calls,
            )
        }

    @Test
    fun movesAfterAnItemOrFirst() =
        runTest {
            val checklist = checklist()
            val ids = listOf("i1", "i2", "i3")

            checklist.move(dobble, moveUpPlace(ids, 2)!!.afterKey)
            checklist.move(skiPasses, moveDownPlace(listOf("i1", "i3", "i2"), 0)!!.afterKey)
            checklist.move(boardGames, null)

            assertEquals(listOf("moveChecklistItem i3 i1", "moveChecklistItem i1 i3", "moveChecklistItem i2 null"), repository.calls)
            assertEquals(listOf("i2", "i3", "i1"), checklist.loaded().map { it.id })
        }

    @Test
    fun deletes() =
        runTest {
            val checklist = checklist()

            checklist.delete(boardGames)

            assertEquals(listOf("deleteChecklistItem i2"), repository.calls)
            assertEquals(listOf("i1", "i3"), checklist.loaded().map { it.id })
        }

    @Test
    fun aFailedChangeGoesBackAndComesOutOfTheFailures() =
        runTest {
            val checklist = checklist()
            val failures = mutableListOf<Exception>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { checklist.failures.collect { failures += it } }
            repository.failure = IllegalStateException("The server refused it")

            checklist.setTicked(boardGames, ticked = true)
            checklist.delete(dobble)

            assertEquals(2, failures.size)
            assertIs<IllegalStateException>(failures.first())
            assertEquals(listOf(true, false, false), checklist.loaded().map { it.ticked })
            assertEquals(listOf("i1", "i2", "i3"), checklist.loaded().map { it.id })
        }

    @Test
    fun aFailedAddCallsOnFailed() =
        runTest {
            val checklist = checklist()
            var failed = false
            repository.failure = IllegalStateException("The server refused it")

            checklist.add("Uno", indent = 0, afterItemId = null, onFailed = { failed = true })

            assertTrue(failed)
        }

    @Test
    fun enterInAnItemClosesItAndOpensAnInputUnderItAtItsIndent() =
        runTest {
            val checklist = checklist()
            checklist.startEditing("i3")

            checklist.addBelow(dobble)

            assertNull(checklist.editingItemId)
            assertEquals("i3", checklist.insertion?.afterItemId)
            assertEquals(1, checklist.insertion?.indent)
        }

    @Test
    fun leavingAnItemSavesWhatWasTyped() =
        runTest {
            val checklist = checklist()
            checklist.startEditing("i2")

            checklist.finishEditing(boardGames, "Board games ")
            checklist.finishEditing(dobble, "Dobble and Uno")

            assertNull(checklist.editingItemId)
            assertEquals(listOf("changeChecklistItem i3 Dobble and Uno null"), repository.calls)
        }

    @Test
    fun eachEnterInTheInputAddsUnderTheItemAddedBefore() =
        runTest {
            val checklist = checklist()
            checklist.addBelow(dobble)

            checklist.submitInsertion("Uno", indent = 1, onSent = {}, onFailed = {})
            checklist.submitInsertion("Jungle Speed", indent = 1, onSent = {}, onFailed = {})

            assertEquals(listOf("addChecklistItem n1 Uno 1 i3", "addChecklistItem n1 Jungle Speed 1 added-1"), repository.calls)
            assertEquals("added-2", checklist.insertion?.afterItemId)
        }

    @Test
    fun textLeftInTheInputWhileAnAddIsOnItsWayIsAddedAfterIt() =
        runTest {
            val checklist = SavedChecklist("n1", repository, CoroutineScope(StandardTestDispatcher(testScheduler)))
            checklist.addBelow(dobble)

            checklist.submitInsertion("Uno", indent = 1, onSent = {}, onFailed = {})
            checklist.leaveInsertion("Jungle Speed", indent = 1)
            advanceUntilIdle()

            assertNull(checklist.insertion)
            assertEquals(listOf("addChecklistItem n1 Uno 1 i3", "addChecklistItem n1 Jungle Speed 1 added-1"), repository.calls)
        }

    @Test
    fun backspaceInAnEmptiedItemDeletesItAndEditsTheOneAbove() =
        runTest {
            val checklist = checklist()
            checklist.startEditing("i3")

            checklist.deleteEmpty(dobble, focusItemId = "i2")
            // Its input goes, which leaves it emptied.
            checklist.finishEditing(dobble, "")

            assertEquals(listOf("deleteChecklistItem i3"), repository.calls)
            assertEquals("i2", checklist.editingItemId)
        }

    @Test
    fun startAddingShowsTheInputThoughThereAreNoItems() =
        runTest {
            val checklist = checklist()

            checklist.startAdding()

            assertTrue(checklist.started)
            assertEquals(1, checklist.addFocusRequest)
        }
}
