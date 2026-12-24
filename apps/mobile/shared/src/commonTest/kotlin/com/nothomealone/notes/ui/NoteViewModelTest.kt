package com.nothomealone.notes.ui

import com.nothomealone.di.AppScope
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.LiveEventStream
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesEvents
import com.nothomealone.notes.NotesStates
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalCoroutinesApi::class)
class NoteViewModelTest {
    private val liveEvents = LiveEventStream()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Anna (`m1`) with [ownerId]'s note `n1` open. */
    private fun TestScope.model(
        ownerId: String,
        repository: FakeNotesRepository = FakeNotesRepository(note = NotesStates.note(id = "n1", ownerId = ownerId)),
    ): NoteViewModel {
        val model =
            NoteViewModel(
                "n1",
                repository,
                NotesStates.membersRepository,
                liveEvents,
                flowOf(NotesStates.owner),
                AppScope(backgroundScope.coroutineContext),
                CarriedNotices(),
            )
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    private fun event(
        type: String,
        noteId: String = "n1",
    ) = LiveEvent(
        type = type,
        occurredAt = "2026-12-16T12:00:00Z",
        fields = buildJsonObject { put("noteId", JsonPrimitive(noteId)) },
    )

    @Test
    fun anotherMembersNoteMadePrivateIsNoLongerShared() =
        runTest {
            val model = model(ownerId = "m2")

            liveEvents.emit(event(NotesEvents.NOTE_HIDDEN))

            assertEquals(NoteGone.NoLongerShared, model.uiState.value.gone)
        }

    @Test
    fun theirOwnNoteMadePrivateOnAnotherDeviceStaysOpen() =
        runTest {
            val model = model(ownerId = "m1")

            liveEvents.emit(event(NotesEvents.NOTE_HIDDEN))

            assertNull(model.uiState.value.gone)
        }

    @Test
    fun aDeletedNoteGoesWhoeverOwnedIt() =
        runTest {
            val model = model(ownerId = "m1")

            liveEvents.emit(event(NotesEvents.NOTE_DELETED))

            assertEquals(NoteGone.Deleted, model.uiState.value.gone)
        }

    @Test
    fun anotherNotesEventsChangeNothing() =
        runTest {
            val model = model(ownerId = "m2")

            liveEvents.emit(event(NotesEvents.NOTE_DELETED, noteId = "n2"))
            liveEvents.emit(event(NotesEvents.NOTE_HIDDEN, noteId = "n2"))
            liveEvents.emit(event(NotesEvents.NOTE_SAVED))

            assertNull(model.uiState.value.gone)
        }

    @Test
    fun deletingTheNoteHereDeletesItThenLeaves() =
        runTest {
            val repository = FakeNotesRepository()
            val model = model(ownerId = "m1", repository = repository)

            model.onDelete(NotesStates.note(id = "n1"))

            model.closed.first()
            assertEquals(listOf("refreshNote n1", "deleteNote n1"), repository.calls)
        }

    @Test
    fun archivingTheNoteHereSavesWhatWaitsThenLeaves() =
        runTest {
            val note = NotesStates.note(id = "n1", ownerId = "m1")
            val repository = FakeNotesRepository(note = note)
            val model = model(ownerId = "m1", repository = repository)
            model.editing.change(note, note.title, "mine")

            model.onArchive(note)

            model.closed.first()
            assertEquals(listOf("refreshNote", "saveNote", "archiveNote"), repository.calls.map { it.substringBefore(' ') })
        }

    @Test
    fun theNoteLoadsAgainWhenItOpensSoASaveElsewhereSinceShows() =
        runTest {
            val repository = FakeNotesRepository()

            model(ownerId = "m1", repository = repository)

            assertEquals(listOf("refreshNote n1"), repository.calls)
        }

    @Test
    fun backFromANoteGoneWhileOpenLeavesWithoutSavingIntoIt() =
        runTest {
            val note = NotesStates.note(id = "n1", ownerId = "m1")
            val repository = FakeNotesRepository(note = note)
            val model = model(ownerId = "m1", repository = repository)
            model.editing.change(note, note.title, "mine")

            liveEvents.emit(event(NotesEvents.NOTE_DELETED))

            assertTrue(model.mayLeave())
            assertTrue(repository.calls.none { it.startsWith("saveNote") })
        }
}
