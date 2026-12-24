package com.nothomealone.notes.ui

import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.FakeNotesRepository.Companion.MADE_NOTE_ID
import com.nothomealone.notes.data.NoteColour
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
class NewNoteDraftTest {
    private val repository = FakeNotesRepository()
    private val exits = mutableListOf<NewNoteExit>()

    private fun TestScope.draft(
        title: String = "",
        folderId: String? = null,
    ): NewNoteDraft {
        val draft = NewNoteDraft(repository, folderId, checklistTitle = "Checklist", scope = backgroundScope, initialTitle = title)
        backgroundScope.launch { draft.exits.collect { exits += it } }
        return draft
    }

    @Test
    fun aDraftWithNoContentMakesNothing() =
        runTest {
            val draft = draft()
            draft.change(" ", "")
            draft.choose { it.copy(pinned = true) }

            draft.keep()
            draft.leave()
            runCurrent()

            assertEquals(emptyList(), repository.calls)
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Back(made = false)), exits)
        }

    @Test
    fun theNoteIsMadeThenGetsItsOptions() =
        runTest {
            val draft = draft(title = "Shopping", folderId = "f1")
            draft.choose { it.copy(pinned = true, colour = NoteColour.entries.first(), shared = true) }

            draft.done()
            runCurrent()

            assertEquals(
                listOf(
                    "createNote Shopping||",
                    "pinNote $MADE_NOTE_ID",
                    "recolourNote $MADE_NOTE_ID ${NoteColour.entries.first().apiValue}",
                    "shareNote $MADE_NOTE_ID",
                    "fileNote $MADE_NOTE_ID f1",
                ),
                repository.calls,
            )
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Back(made = true)), exits)
        }

    @Test
    fun aChecklistWithNoTitleGetsItsOwn() =
        runTest {
            val draft = draft()
            draft.checklist.add("Milk")

            draft.done()
            runCurrent()

            assertEquals(listOf("createNote Checklist||0:Milk"), repository.calls)
        }

    @Test
    fun aRetryAfterTheNoteWasMadeOnlySetsWhatIsLeft() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            repository.createGate = gate
            val draft = draft(title = "Shopping")
            draft.choose { it.copy(pinned = true) }
            draft.done()
            runCurrent()
            repository.failure = IllegalStateException("offline")
            gate.complete(Unit)
            runCurrent()
            assertEquals(NewNoteProblem.OptionsNotSet, draft.state.value.problem)
            assertEquals(emptyList(), exits)

            repository.failure = null
            draft.done()
            runCurrent()

            assertEquals(listOf("createNote Shopping||", "pinNote $MADE_NOTE_ID"), repository.calls)
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Back(made = true)), exits)
        }

    @Test
    fun onlyASecondBackLeavesADraftThatCannotBeSaved() =
        runTest {
            repository.failure = IllegalStateException("offline")
            val draft = draft(title = "Shopping")

            draft.done()
            runCurrent()
            draft.leave()
            runCurrent()
            assertEquals(NewNoteProblem.NotMade, draft.state.value.problem)
            draft.done()
            runCurrent()
            assertEquals(emptyList(), exits)

            draft.leave()
            runCurrent()
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Back(made = false)), exits)
        }

    @Test
    fun twoQuickBacksMakeOneNoteAndGoBackOnce() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            repository.createGate = gate
            val draft = draft(title = "Shopping")

            draft.leave()
            runCurrent()
            draft.leave()
            gate.complete(Unit)
            runCurrent()

            assertEquals(listOf("createNote Shopping||"), repository.calls)
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Back(made = true)), exits)
        }

    @Test
    fun aDraftKeptWhileTheMemberIsElsewhereOpensAsItsNote() =
        runTest {
            val draft = draft()
            draft.change("Shopping", "")

            draft.keep()
            runCurrent()
            draft.keep()
            runCurrent()

            assertEquals(listOf("createNote Shopping||"), repository.calls)
            assertEquals(listOf<NewNoteExit>(NewNoteExit.Open(MADE_NOTE_ID)), exits)
        }

    @Test
    fun aNewFolderIsPickedOnceMadeAndSaysWhenItCannotBe() =
        runTest {
            val draft = draft()
            val failures = mutableListOf<Exception>()
            backgroundScope.launch { draft.failures.collect { failures += it } }

            repository.failure = IllegalStateException("offline")
            draft.makeFolder("Trips", NoteColour.entries.first())
            runCurrent()
            assertEquals(1, failures.size)
            assertNull(draft.state.value.options.folderId)

            repository.failure = null
            draft.makeFolder("Trips", NoteColour.entries.first())
            runCurrent()
            assertEquals("new-folder", draft.state.value.options.folderId)
        }
}
