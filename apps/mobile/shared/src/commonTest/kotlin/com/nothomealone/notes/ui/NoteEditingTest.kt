package com.nothomealone.notes.ui

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.Note
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class NoteEditingTest {
    private val note = NotesStates.note()
    private val repository = FakeNotesRepository(note = note)

    private fun TestScope.editing() = NoteEditing(note.id, repository, backgroundScope)

    private val saves get() = repository.calls.filter { it.startsWith("saveNote") }

    @Test
    fun itSavesASecondAfterTypingStopsNamingTheVersionItStartedFrom() =
        runTest {
            val editing = editing()

            editing.change(note, note.title, "a")
            advanceTimeBy(900)
            editing.change(note, note.title, "ab")
            advanceTimeBy(999)
            runCurrent()
            assertEquals(emptyList(), saves)

            advanceTimeBy(2)
            runCurrent()
            assertEquals(listOf("saveNote n1 3 ${note.title}|ab"), saves)
            assertTrue(editing.state.value.saved)
            assertNull(editing.state.value.draft)
        }

    @Test
    fun typedBackToTheNoteAsSavedNothingWaits() =
        runTest {
            val editing = editing()

            editing.change(note, "${note.title} ", note.text)
            settle()

            assertFalse(editing.state.value.hasChanges)
            assertEquals(emptyList(), saves)
        }

    @Test
    fun whatIsTypedWhileASaveRunsStaysAChangeOnTheVersionItMade() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            repository.saveGate = gate
            val editing = editing()

            editing.change(note, note.title, "a")
            advanceTimeBy(1_001)
            runCurrent()
            assertTrue(editing.state.value.saving)
            editing.change(note, note.title, "ab")
            gate.complete(Unit)
            runCurrent()

            assertEquals(NoteDraft(note.title, "ab", baseVersion = 4), editing.state.value.draft)
            settle()
            assertEquals(listOf("saveNote n1 3 ${note.title}|a", "saveNote n1 4 ${note.title}|ab"), saves)
            assertNull(editing.state.value.draft)
        }

    @Test
    fun noTitleAndNoTextNeedContentAndSaveNothing() =
        runTest {
            val editing = editing()

            editing.change(note, " ", "")
            settle()

            assertTrue(editing.state.value.needsContent)
            assertEquals(emptyList(), saves)
        }

    @Test
    fun aSaveRefusedAsSavedSinceOpensTheConflictAndPausesAutosave() =
        runTest {
            repository.saveFailure = savedSince()
            val editing = editing()

            editing.change(note, note.title, "mine")
            settle()
            editing.change(note, note.title, "mine, more")
            settle()

            assertTrue(editing.state.value.conflict)
            assertFalse(editing.state.value.saveFailed)
            assertEquals(1, saves.size)
        }

    @Test
    fun saveMineSavesOverTheNewerVersion() =
        runTest {
            val editing = conflicted()

            editing.saveMine(newer)
            settle()

            assertEquals("saveNote n1 5 ${note.title}|mine", saves.last())
            assertFalse(editing.state.value.conflict)
            assertNull(editing.state.value.draft)
        }

    @Test
    fun keepMineMakesThemAPrivateNoteAndOpensIt() =
        runTest {
            val editing = conflicted()
            var opened: Note? = null

            editing.keepMine { opened = it }
            settle()

            assertTrue("createNote ${note.title}|mine|" in repository.calls)
            assertEquals(FakeNotesRepository.MADE_NOTE_ID, opened?.id)
            assertFalse(editing.state.value.conflict)
            assertNull(editing.state.value.draft)
        }

    @Test
    fun discardMineTakesTheNewerVersion() =
        runTest {
            val editing = conflicted()

            editing.discard()
            settle()

            assertFalse(editing.state.value.conflict)
            assertNull(editing.state.value.draft)
            assertEquals(1, saves.size)
        }

    @Test
    fun backSavesWhatWaitsThenLeaves() =
        runTest {
            val editing = editing()
            editing.change(note, note.title, "mine")

            assertTrue(editing.mayLeave())
            assertEquals(listOf("saveNote n1 3 ${note.title}|mine"), saves)
        }

    @Test
    fun backStaysOnceWhenTheSaveNeedsContentThenLeaves() =
        runTest {
            val editing = editing()
            editing.change(note, "", "")

            assertFalse(editing.mayLeave())
            assertTrue(editing.state.value.needsContent)
            assertTrue(editing.mayLeave())
        }

    @Test
    fun backAfterAFailedAutosaveSavesAgain() =
        runTest {
            repository.saveFailure = IllegalStateException("offline")
            val editing = editing()
            editing.change(note, note.title, "mine")
            settle()
            assertTrue(editing.state.value.saveFailed)
            repository.saveFailure = null

            assertTrue(editing.mayLeave())
            assertEquals(2, saves.size)
            assertNull(editing.state.value.draft)
        }

    @Test
    fun backStaysOnceWhenTheSaveFailsAgainThenTriesOnceMoreAndLeaves() =
        runTest {
            repository.saveFailure = IllegalStateException("offline")
            val editing = editing()
            editing.change(note, note.title, "mine")
            settle()

            assertFalse(editing.mayLeave())
            assertTrue(editing.state.value.saveFailed)
            assertTrue(editing.mayLeave())
            assertEquals(3, saves.size)
        }

    @Test
    fun backWhileAnotherBackStillSavesIsLeftOut() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            repository.saveGate = gate
            val editing = editing()
            editing.change(note, note.title, "mine")
            val first = async { editing.mayLeave() }
            runCurrent()

            assertFalse(editing.mayLeave())
            gate.complete(Unit)
            assertTrue(first.await())
            assertEquals(1, saves.size)
        }

    @Test
    fun historySavesWhatWaitsBeforeItOpens() =
        runTest {
            val editing = editing()
            editing.change(note, note.title, "mine")

            assertTrue(editing.mayOpenHistory())
            assertEquals(listOf("saveNote n1 3 ${note.title}|mine"), saves)
        }

    @Test
    fun historyWaitsForTheConflictsAnswer() =
        runTest {
            repository.saveFailure = savedSince()
            val editing = editing()
            editing.change(note, note.title, "mine")

            assertFalse(editing.mayOpenHistory())
            assertTrue(editing.state.value.conflict)
        }

    @Test
    fun backNeverLeavesWhileTheConflictWaits() =
        runTest {
            val editing = conflicted()

            assertFalse(editing.mayLeave())
            assertFalse(editing.mayLeave())
        }

    @Test
    fun anotherMembersSaveReloadsTheNoteWithNothingWaitingAndShowsWhoSaved() =
        runTest {
            val editing = editing()

            editing.onSaved(note, version = 4, savedBy = "m2", memberId = "m1")
            settle()

            assertTrue("refreshNote n1" in repository.calls)
            assertEquals(OthersSave("m2", 4), editing.state.value.othersSave)
        }

    @Test
    fun anotherMembersSaveLeavesChangesWaitingAsTheyAre() =
        runTest {
            val editing = editing()
            editing.change(note, note.title, "mine")

            editing.onSaved(note, version = 4, savedBy = "m2", memberId = "m1")
            runCurrent()

            assertFalse("refreshNote n1" in repository.calls)
            assertEquals(NoteDraft(note.title, "mine", baseVersion = 3), editing.state.value.draft)
            assertEquals(OthersSave("m2", 4), editing.state.value.othersSave)
        }

    @Test
    fun theirOwnSaveOrAnOlderOneShowsNoBanner() =
        runTest {
            val editing = editing()

            editing.onSaved(note, version = 4, savedBy = "m1", memberId = "m1")
            editing.onSaved(note, version = 3, savedBy = "m2", memberId = "m1")
            settle()

            assertNull(editing.state.value.othersSave)
        }

    private val newer = note.copy(version = 5, text = "theirs", updatedBy = "m2")

    private fun TestScope.conflicted(): NoteEditing {
        repository.saveFailure = savedSince()
        val editing = editing()
        editing.change(note, note.title, "mine")
        settle()
        repository.saveFailure = null
        return editing
    }

    private fun savedSince() =
        ApiProblemException(ApiProblem(type = "/problems/note-saved-since", title = "Saved since", status = 409), Headers.Empty)
}

/** Runs what the editing started in its background scope, which advanceUntilIdle leaves alone. */
@OptIn(ExperimentalCoroutinesApi::class)
private fun TestScope.settle() {
    advanceTimeBy(SETTLE_MILLIS)
    runCurrent()
}

private const val SETTLE_MILLIS = 10_000L
