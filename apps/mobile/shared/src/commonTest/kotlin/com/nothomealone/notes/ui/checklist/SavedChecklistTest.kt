package com.nothomealone.notes.ui.checklist

import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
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
    fun aMoveShowsBeforeTheServerAnswersSoTheNextStartsFromIt() =
        runTest {
            val answered = CompletableDeferred<Unit>()
            val slow =
                object : NotesRepository by repository {
                    override suspend fun moveChecklistItem(
                        noteId: String,
                        itemId: String,
                        afterItemId: String?,
                    ) {
                        answered.await()
                        repository.moveChecklistItem(noteId, itemId, afterItemId)
                    }
                }
            val checklist = SavedChecklist("n1", slow, CoroutineScope(UnconfinedTestDispatcher(testScheduler)))

            checklist.move(dobble, afterItemId = "i1")
            assertEquals(listOf("i1", "i3", "i2"), checklist.loaded().map { it.id })
            checklist.move(dobble, afterItemId = null)
            assertEquals(listOf("i3", "i1", "i2"), checklist.loaded().map { it.id })

            answered.complete(Unit)
            runCurrent()
            assertEquals(listOf("i3", "i1", "i2"), checklist.loaded().map { it.id })
        }

    @Test
    fun deletes() =
        runTest {
            val checklist = checklist()

            checklist.delete(boardGames, afterItemId = "i1")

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
            checklist.delete(dobble, afterItemId = "i2")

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
    fun undoingADeletePutsTheItemBackWhereItWasWithItsTick() =
        runTest {
            val checklist = checklist()
            val deletions = mutableListOf<DeletedItem>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { checklist.deletions.collect { deletions += it } }
            val first = checklist.loaded().first().copy(tickedBy = "m1")

            checklist.delete(first, afterItemId = null)
            runCurrent()
            checklist.undoDelete(deletions.single())
            runCurrent()

            val addedId = "added-1"
            assertEquals(
                listOf(
                    "deleteChecklistItem ${first.id}",
                    "addChecklistItem n1 ${first.text} ${first.indent} null",
                    "moveChecklistItem $addedId null",
                    "tickChecklistItem $addedId true",
                ),
                repository.calls.filter { "Checklist" in it && !it.startsWith("refresh") },
            )
        }
}
