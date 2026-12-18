package com.nothomealone.notes.ui

import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.FakeNotesRepository.Companion.MADE_NOTE_ID
import com.nothomealone.notes.ui.checklist.DraftChecklist
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class NewNoteDraftTest {
    private val repository = FakeNotesRepository()

    private fun TestScope.draft(
        checklist: Boolean = false,
        folderId: String? = null,
    ) = NewNoteDraft(
        repository = repository,
        folderId = folderId,
        checklistTitle = "Checklist",
        scope = backgroundScope,
        checklist = if (checklist) DraftChecklist() else null,
    )

    @Test
    fun nothingIsMadeUntilTheDraftHasContent() =
        runTest {
            val draft = draft()

            draft.change(" ", "")
            settle()

            assertEquals(emptyList(), repository.calls)
            assertFalse(draft.hasContent)
        }

    @Test
    fun theFirstSaveMakesTheNoteASecondAfterTypingStopsAndOpensIt() =
        runTest {
            val draft = draft()

            draft.change("Shopping", "")
            advanceTimeBy(999)
            runCurrent()
            assertEquals(emptyList(), repository.calls)
            advanceTimeBy(2)
            runCurrent()

            assertEquals(listOf("createNote Shopping||"), repository.calls)
            assertEquals(MADE_NOTE_ID, draft.opened.first())
            assertTrue(draft.state.value.making)
        }

    @Test
    fun aChecklistIsMadeWithItsItemsInOrderEmptyOnesDropped() =
        runTest {
            val draft = draft(checklist = true)
            val checklist = draft.checklist!!
            val milk = checklist.add()!!
            checklist.changeText(milk, " Milk ")
            checklist.add()
            val bread = checklist.add(indent = 1)!!
            checklist.changeText(bread, "Bread")

            draft.changed()
            settle()

            assertEquals(listOf("createNote Checklist||0:Milk,1:Bread"), repository.calls)
        }

    @Test
    fun aTitledChecklistKeepsItsTitle() =
        runTest {
            val draft = draft(checklist = true)
            draft.checklist!!.let { it.changeText(it.add()!!, "Milk") }

            draft.change("Saturday", "")
            settle()

            assertEquals(listOf("createNote Saturday||0:Milk"), repository.calls)
        }

    @Test
    fun aNoteMadeFromAFolderIsFiledInIt() =
        runTest {
            val draft = draft(folderId = "f1")

            draft.change("Shopping", "")
            settle()

            assertEquals(listOf("createNote Shopping||", "fileNote $MADE_NOTE_ID f1"), repository.calls)
        }

    @Test
    fun backFromAnEmptyDraftMakesNothing() =
        runTest {
            val draft = draft(checklist = true)
            draft.checklist!!.add()

            assertTrue(draft.mayLeave())
            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun backMakesTheNoteThenLeavesWithoutOpeningIt() =
        runTest {
            val draft = draft()
            val opened = mutableListOf<String>()
            backgroundScope.launch { draft.opened.collect { opened += it } }
            draft.change("Shopping", "")

            assertTrue(draft.mayLeave())
            settle()

            assertEquals(listOf("createNote Shopping||"), repository.calls)
            assertEquals(emptyList(), opened)
        }

    @Test
    fun backStaysOnceWhenMakingTheNoteFailsThenLeaves() =
        runTest {
            repository.failure = IllegalStateException("offline")
            val draft = draft()
            draft.change("Shopping", "")

            assertFalse(draft.mayLeave())
            assertTrue(draft.state.value.failed)
            assertTrue(draft.mayLeave())
        }

    @Test
    fun backAfterAFailedAutosaveMakesTheNote() =
        runTest {
            repository.failure = IllegalStateException("offline")
            val draft = draft()
            draft.change("Shopping", "")
            settle()
            assertTrue(draft.state.value.failed)
            repository.failure = null

            assertTrue(draft.mayLeave())
            assertEquals(listOf("createNote Shopping||"), repository.calls)
        }

    @Test
    fun backWhileAnotherBackStillMakesTheNoteIsLeftOut() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            repository.createGate = gate
            val draft = draft()
            draft.change("Shopping", "")
            val first = async { draft.mayLeave() }
            runCurrent()

            assertFalse(draft.mayLeave())
            gate.complete(Unit)
            assertTrue(first.await())
            assertEquals(listOf("createNote Shopping||"), repository.calls)
        }

    @Test
    fun theNoteIsMadeOnce() =
        runTest {
            val draft = draft()
            draft.change("Shopping", "")
            settle()

            draft.change("Shopping list", "")
            settle()

            assertEquals(1, repository.calls.count { it.startsWith("createNote") })
        }
}

/** Runs what the editing started in its background scope, which advanceUntilIdle leaves alone. */
@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() {
    advanceTimeBy(SETTLE_MILLIS)
    runCurrent()
}

private const val SETTLE_MILLIS = 10_000L
