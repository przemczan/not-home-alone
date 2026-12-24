package com.nothomealone.notes

import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NewChecklistItem
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NoteVersion
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * A [NotesRepository] the notes' tests drive: its notes, folders, one note, its checklist and its history are
 * set directly, each change is recorded as a line in [calls], and [failure] makes the next changes throw
 * instead. A save answers the note one version higher, as the server does, unless [saveFailure] is set; while
 * [saveGate] is set, a save waits for it, so a test can type while it runs, and making a note waits for
 * [createGate] alike.
 */
class FakeNotesRepository(
    notes: List<NoteSummary> = NotesStates.notes,
    note: Note = NotesStates.note(),
    checklist: List<ChecklistItem> = emptyList(),
    versions: List<NoteVersionSummary> = emptyList(),
) : NotesRepository {
    val notesState = MutableStateFlow<LoadState<List<NoteSummary>>>(LoadState.Content(notes, NotesStates.LOADED_AT))
    val foldersState = MutableStateFlow<LoadState<List<NoteFolder>>>(LoadState.Content(NotesStates.folders, NotesStates.LOADED_AT))
    val noteState = MutableStateFlow<LoadState<Note>>(LoadState.Content(note, NotesStates.LOADED_AT))
    val checklistState = MutableStateFlow<LoadState<List<ChecklistItem>>>(LoadState.Content(checklist, NotesStates.LOADED_AT))
    val versionsState = MutableStateFlow<LoadState<List<NoteVersionSummary>>>(LoadState.Content(versions, NotesStates.LOADED_AT))
    val versionState = MutableStateFlow<LoadState<NoteVersion>>(LoadState.Loading)
    val calls = mutableListOf<String>()
    var failure: Exception? = null
    var saveFailure: Exception? = null
    var saveGate: CompletableDeferred<Unit>? = null
    var createGate: CompletableDeferred<Unit>? = null
    private var nextItemNumber = 1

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

    override suspend fun createNote(
        title: String,
        text: String,
        checklist: List<NewChecklistItem>,
    ): Note {
        record("createNote $title|$text|${checklist.joinToString(",") { "${it.indent}:${it.text}" }}")
        createGate?.await()
        return NotesStates.note(id = MADE_NOTE_ID, title = title, text = text, shared = false).copy(version = 1)
    }

    override suspend fun saveNote(
        noteId: String,
        title: String,
        text: String,
        baseVersion: Int,
    ): Note {
        calls += "saveNote $noteId $baseVersion $title|$text"
        saveGate?.await()
        saveFailure?.let { throw it }
        val current = (noteState.value as LoadState.Content).data
        val saved = current.copy(title = title, text = text, version = baseVersion + 1, updatedBy = NotesStates.owner.memberId!!)
        noteState.value = LoadState.Content(saved, NotesStates.LOADED_AT)
        return saved
    }

    override fun checklist(noteId: String): Flow<LoadState<List<ChecklistItem>>> = checklistState

    override suspend fun refreshChecklist(noteId: String) {
        calls += "refreshChecklist $noteId"
    }

    override suspend fun addChecklistItem(
        noteId: String,
        text: String,
        indent: Int,
        afterItemId: String?,
    ): ChecklistItem {
        record("addChecklistItem $noteId $text $indent $afterItemId")
        val added = ChecklistItem("added-${nextItemNumber++}", noteId, text, indent, tickedBy = null)
        updateItems { items ->
            val at = if (afterItemId == null) items.size else items.indexOfFirst { it.id == afterItemId } + 1
            items.toMutableList().apply { add(at, added) }
        }
        return added
    }

    override suspend fun changeChecklistItem(
        noteId: String,
        itemId: String,
        text: String?,
        indent: Int?,
    ) {
        record("changeChecklistItem $itemId $text $indent")
        updateItems { items ->
            items.map { if (it.id == itemId) it.copy(text = text ?: it.text, indent = indent ?: it.indent) else it }
        }
    }

    override suspend fun tickChecklistItem(
        noteId: String,
        itemId: String,
        ticked: Boolean,
    ) {
        record("tickChecklistItem $itemId $ticked")
        updateItems { items ->
            items.map { if (it.id == itemId) it.copy(tickedBy = NotesStates.owner.memberId.takeIf { ticked }) else it }
        }
    }

    override suspend fun moveChecklistItem(
        noteId: String,
        itemId: String,
        afterItemId: String?,
    ) {
        record("moveChecklistItem $itemId $afterItemId")
        updateItems { items ->
            val moving = items.first { it.id == itemId }
            val rest = items - moving
            val at = if (afterItemId == null) 0 else rest.indexOfFirst { it.id == afterItemId } + 1
            rest.toMutableList().apply { add(at, moving) }
        }
    }

    override suspend fun deleteChecklistItem(
        noteId: String,
        itemId: String,
    ) {
        record("deleteChecklistItem $itemId")
        updateItems { items -> items.filterNot { it.id == itemId } }
    }

    override fun versions(noteId: String): Flow<LoadState<List<NoteVersionSummary>>> = versionsState

    override suspend fun refreshVersions(noteId: String) {
        calls += "refreshVersions $noteId"
    }

    override fun version(
        noteId: String,
        versionId: String,
    ): Flow<LoadState<NoteVersion>> = versionState

    override suspend fun refreshVersion(
        noteId: String,
        versionId: String,
    ) {
        calls += "refreshVersion $noteId $versionId"
    }

    override suspend fun restoreNoteVersion(
        noteId: String,
        versionId: String,
    ): Note = changed("restoreNoteVersion $noteId $versionId", noteId)

    private fun updateItems(change: (List<ChecklistItem>) -> List<ChecklistItem>) {
        val items = (checklistState.value as? LoadState.Content)?.data.orEmpty()
        checklistState.value = LoadState.Content(change(items), NotesStates.LOADED_AT)
    }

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

    companion object {
        /** The id [createNote] answers. */
        const val MADE_NOTE_ID = "made"
    }
}
