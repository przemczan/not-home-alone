package com.nothomealone.notes

import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * A [NotesRepository] the notes' tests drive: its notes, folders and one note are set directly, each
 * change is recorded as a line in [calls], and [failure] makes the next changes throw instead.
 */
class FakeNotesRepository(
    notes: List<NoteSummary> = NotesStates.notes,
    note: Note = NotesStates.note(),
) : NotesRepository {
    val notesState = MutableStateFlow<LoadState<List<NoteSummary>>>(LoadState.Content(notes, NotesStates.LOADED_AT))
    val foldersState = MutableStateFlow<LoadState<List<NoteFolder>>>(LoadState.Content(NotesStates.folders, NotesStates.LOADED_AT))
    val noteState = MutableStateFlow<LoadState<Note>>(LoadState.Content(note, NotesStates.LOADED_AT))
    val calls = mutableListOf<String>()
    var failure: Exception? = null

    override fun notes(place: NotesPlace): Flow<LoadState<List<NoteSummary>>> = notesState

    override val folders: Flow<LoadState<List<NoteFolder>>> = foldersState

    override fun note(noteId: String): Flow<LoadState<Note>> = noteState

    override suspend fun refreshNotes(place: NotesPlace) {
        calls += "refreshNotes $place"
    }

    override suspend fun refreshFolders() {
        calls += "refreshFolders"
    }

    override suspend fun refreshNote(noteId: String) {
        calls += "refreshNote $noteId"
    }

    override suspend fun deleteNote(noteId: String) = record("deleteNote $noteId")

    override suspend fun shareNote(noteId: String): Note = changed("shareNote $noteId", noteId)

    override suspend fun makeNotePrivate(noteId: String): Note = changed("makeNotePrivate $noteId", noteId)

    override suspend fun recolourNote(
        noteId: String,
        colour: NoteColour?,
    ): Note = changed("recolourNote $noteId ${colour?.apiValue}", noteId)

    override suspend fun fileNote(
        noteId: String,
        folderId: String?,
    ): Note = changed("fileNote $noteId $folderId", noteId)

    override suspend fun pinNote(noteId: String): Note = changed("pinNote $noteId", noteId)

    override suspend fun unpinNote(noteId: String): Note = changed("unpinNote $noteId", noteId)

    override suspend fun archiveNote(noteId: String): Note = changed("archiveNote $noteId", noteId)

    override suspend fun unarchiveNote(noteId: String): Note = changed("unarchiveNote $noteId", noteId)

    override suspend fun makeFolder(
        name: String,
        colour: NoteColour,
    ): NoteFolder {
        record("makeFolder $name ${colour.apiValue}")
        return NoteFolder("new-folder", name, colour, noteCount = 0)
    }

    override suspend fun changeFolder(
        folderId: String,
        name: String,
        colour: NoteColour,
    ): NoteFolder {
        record("changeFolder $folderId $name ${colour.apiValue}")
        return NoteFolder(folderId, name, colour, noteCount = 0)
    }

    override suspend fun deleteFolder(folderId: String) = record("deleteFolder $folderId")

    private fun changed(
        call: String,
        noteId: String,
    ): Note {
        record(call)
        return NotesStates.note(id = noteId)
    }

    private fun record(call: String) {
        failure?.let { throw it }
        calls += call
    }
}
