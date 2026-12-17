package com.nothomealone.notes.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.FileNoteRequest
import com.nothomealone.api.models.MakeNoteFolderRequest
import com.nothomealone.api.models.RecolourNoteRequest
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.ModuleKeys
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.flow.Flow

/**
 * Notes (docs/notes/spec.md) through the QueryCache, in memory only (docs/mobile-app/decisions/0006): the
 * notes of each place of the notebook, the member's folders and each note. A live event invalidates what it
 * makes out of date ([com.nothomealone.notes.NotesModuleEntry]); a change made here invalidates what it
 * changes, and the screens showing it load again.
 */
interface NotesRepository {
    /** The notes of [place], pinned ones among them, in the server's order ([noteSectionsOf] splits them). */
    fun notes(place: NotesPlace): Flow<LoadState<List<NoteSummary>>>

    /** The member's own folders with their counts, in the server's order. */
    val folders: Flow<LoadState<List<NoteFolder>>>

    /** One note; a private note of another member's, or a deleted one, fails as not found ([isNoteNotFound]). */
    fun note(noteId: String): Flow<LoadState<Note>>

    suspend fun refreshNotes(place: NotesPlace)

    suspend fun refreshFolders()

    suspend fun refreshNote(noteId: String)

    /** Deletes the note for good, for everyone. */
    suspend fun deleteNote(noteId: String)

    /** Shares the note with the family; the owner's alone. */
    suspend fun shareNote(noteId: String): Note

    /** Makes the note private again, taking it off the other members' screens; the owner's alone. */
    suspend fun makeNotePrivate(noteId: String): Note

    /** Gives the note [colour], the same for everyone; null for No colour. */
    suspend fun recolourNote(
        noteId: String,
        colour: NoteColour?,
    ): Note

    /** Files the note in a folder of the member's, or in No folder for null; for the member alone. */
    suspend fun fileNote(
        noteId: String,
        folderId: String?,
    ): Note

    suspend fun pinNote(noteId: String): Note

    suspend fun unpinNote(noteId: String): Note

    suspend fun archiveNote(noteId: String): Note

    suspend fun unarchiveNote(noteId: String): Note

    suspend fun makeFolder(
        name: String,
        colour: NoteColour,
    ): NoteFolder

    /** Renames and recolours a folder of the member's. */
    suspend fun changeFolder(
        folderId: String,
        name: String,
        colour: NoteColour,
    ): NoteFolder

    /** Deletes a folder of the member's; its notes move to No folder. */
    suspend fun deleteFolder(folderId: String)
}

/** Notes' QueryCache keys; every one is under the module's key, so switching it off loads them all again. */
object NotesQueries {
    const val ROOT = ModuleKeys.NOTES

    /** Every place's notes, whatever the place; [notes] names one. */
    const val NOTES = "$ROOT/notes"
    const val FOLDERS = "$ROOT/folders"

    /** Every note's own key, whatever its id; [note] names one. */
    const val NOTE = "$ROOT/note"

    fun notes(place: NotesPlace): String =
        when (place) {
            NotesPlace.All -> "$NOTES/all"
            is NotesPlace.Folder -> "$NOTES/folder/${place.folderId}"
            NotesPlace.NoFolder -> "$NOTES/no-folder"
            NotesPlace.Archive -> "$NOTES/archive"
        }

    fun note(noteId: String): String = "$NOTE/$noteId"
}

/** Whether a note's load failed as the server's not found: deleted, private to another member, or never there. */
fun isNoteNotFound(cause: Exception): Boolean = (cause as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value

class ApiNotesRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : NotesRepository {
    // Made once, so screens collecting it again share one load.
    override val folders: Flow<LoadState<List<NoteFolder>>> =
        queryCache.observe(NotesQueries.FOLDERS) {
            signedInApi
                .api()
                .listNoteFolders()
                .body()
                .folders
                .mapNotNull { it.toNoteFolder() }
        }

    override fun notes(place: NotesPlace): Flow<LoadState<List<NoteSummary>>> =
        queryCache.observe(NotesQueries.notes(place)) {
            signedInApi
                .api()
                .listNotes(place)
                .body()
                .notes
                .map { it.toNoteSummary() }
        }

    override fun note(noteId: String): Flow<LoadState<Note>> =
        queryCache.observe(NotesQueries.note(noteId)) {
            signedInApi
                .api()
                .getNote(noteId)
                .body()
                .toNote()
        }

    override suspend fun refreshNotes(place: NotesPlace) = queryCache.refresh(NotesQueries.notes(place))

    override suspend fun refreshFolders() = queryCache.refresh(NotesQueries.FOLDERS)

    override suspend fun refreshNote(noteId: String) = queryCache.refresh(NotesQueries.note(noteId))

    override suspend fun deleteNote(noteId: String) {
        signedInApi.api().deleteNote(noteId)
        // The deleted note's own key is left: its screen closes rather than load a note that is gone.
        invalidateNotesAndFolders()
    }

    override suspend fun shareNote(noteId: String): Note = changed(api().shareNote(noteId).body().toNote())

    override suspend fun makeNotePrivate(noteId: String): Note = changed(api().makeNotePrivate(noteId).body().toNote())

    override suspend fun recolourNote(
        noteId: String,
        colour: NoteColour?,
    ): Note {
        val request = RecolourNoteRequest(colour?.let { RecolourNoteRequest.Colour.valueOf(it.apiValue) })
        return changed(api().recolourNote(noteId, request).body().toNote())
    }

    override suspend fun fileNote(
        noteId: String,
        folderId: String?,
    ): Note = changed(api().fileNote(noteId, FileNoteRequest(folderId)).body().toNote())

    override suspend fun pinNote(noteId: String): Note = changed(api().pinNote(noteId).body().toNote())

    override suspend fun unpinNote(noteId: String): Note = changed(api().unpinNote(noteId).body().toNote())

    override suspend fun archiveNote(noteId: String): Note = changed(api().archiveNote(noteId).body().toNote())

    override suspend fun unarchiveNote(noteId: String): Note = changed(api().unarchiveNote(noteId).body().toNote())

    override suspend fun makeFolder(
        name: String,
        colour: NoteColour,
    ): NoteFolder {
        val folder =
            signedInApi
                .api()
                .makeNoteFolder(folderRequest(name, colour))
                .body()
                .toNoteFolder() ?: error("The server answered a folder with no id")
        invalidateNotesAndFolders()
        return folder
    }

    override suspend fun changeFolder(
        folderId: String,
        name: String,
        colour: NoteColour,
    ): NoteFolder {
        val folder =
            signedInApi
                .api()
                .changeNoteFolder(folderId, folderRequest(name, colour))
                .body()
                .toNoteFolder() ?: error("The server answered a folder with no id")
        invalidateNotesAndFolders()
        return folder
    }

    override suspend fun deleteFolder(folderId: String) {
        signedInApi.api().deleteNoteFolder(folderId)
        invalidateNotesAndFolders()
    }

    /** Keeps the server's answer as the note's own, and loads the lists again, whose cards and counts it changes. */
    private suspend fun changed(note: Note): Note {
        queryCache.put(NotesQueries.note(note.id), note)
        invalidateNotesAndFolders()
        return note
    }

    private fun api(): DefaultApi = signedInApi.api()

    private fun invalidateNotesAndFolders() {
        queryCache.invalidate(NotesQueries.NOTES)
        queryCache.invalidate(NotesQueries.FOLDERS)
    }
}

/** The place's notes: All leaves the folder out, No folder asks for `none`, and the Archive for archived ones. */
private suspend fun DefaultApi.listNotes(place: NotesPlace) =
    when (place) {
        NotesPlace.All -> listNotes()
        is NotesPlace.Folder -> listNotes(folder = place.folderId)
        NotesPlace.NoFolder -> listNotes(folder = NO_FOLDER)
        NotesPlace.Archive -> listNotes(archived = DefaultApi.ArchivedListNotes.`true`)
    }

/** The server's name for No folder in the notes' `folder` filter (packages/contracts NO_FOLDER). */
private const val NO_FOLDER = "none"

private fun folderRequest(
    name: String,
    colour: NoteColour,
) = MakeNoteFolderRequest(name.trim(), MakeNoteFolderRequest.Colour.valueOf(colour.apiValue))
