package com.nothomealone.notes.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AddChecklistItemRequest
import com.nothomealone.api.models.ChangeChecklistItemRequest
import com.nothomealone.api.models.CreateNoteRequest
import com.nothomealone.api.models.CreateNoteRequestChecklistInner
import com.nothomealone.api.models.FileNoteRequest
import com.nothomealone.api.models.MakeNoteFolderRequest
import com.nothomealone.api.models.MoveChecklistItemRequest
import com.nothomealone.api.models.RecolourNoteRequest
import com.nothomealone.api.models.SaveNoteRequest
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

    /**
     * Makes a private note owned by the member, in No folder, with [checklist]'s items in their order; its
     * version 1 holds them all.
     */
    suspend fun createNote(
        title: String,
        text: String,
        checklist: List<NewChecklistItem> = emptyList(),
    ): Note

    /**
     * Saves the note's title and text, from [baseVersion], the version the member's edit started from
     * (docs/notes/decisions/0003). The answer becomes the note's own. A save refused as saved since
     * ([isNoteSavedSince]) loads the note again first, so the editor can show the newer version.
     */
    suspend fun saveNote(
        noteId: String,
        title: String,
        text: String,
        baseVersion: Int,
    ): Note

    /** The note's checklist items, in their order. */
    fun checklist(noteId: String): Flow<LoadState<List<ChecklistItem>>>

    suspend fun refreshChecklist(noteId: String)

    /** Adds an item after [afterItemId], or last when null. */
    suspend fun addChecklistItem(
        noteId: String,
        text: String,
        indent: Int,
        afterItemId: String?,
    ): ChecklistItem

    /** Changes an item's text, its indent or both; null leaves either as it is. */
    suspend fun changeChecklistItem(
        noteId: String,
        itemId: String,
        text: String? = null,
        indent: Int? = null,
    )

    suspend fun tickChecklistItem(
        noteId: String,
        itemId: String,
        ticked: Boolean,
    )

    /** Moves an item after [afterItemId], or first when null. */
    suspend fun moveChecklistItem(
        noteId: String,
        itemId: String,
        afterItemId: String?,
    )

    suspend fun deleteChecklistItem(
        noteId: String,
        itemId: String,
    )

    /** The note's last 20 versions, newest first. */
    fun versions(noteId: String): Flow<LoadState<List<NoteVersionSummary>>>

    suspend fun refreshVersions(noteId: String)

    /** One version, whole; one dropped from the history since fails as not found ([isNoteNotFound]). */
    fun version(
        noteId: String,
        versionId: String,
    ): Flow<LoadState<NoteVersion>>

    /** Restores a version, adding a new one; the note's checklist and history load again. */
    suspend fun restoreNoteVersion(
        noteId: String,
        versionId: String,
    ): Note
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

    /** Every note's checklist, whatever the note; [checklist] names one. */
    const val CHECKLIST = "$ROOT/checklist"

    /** Every note's history and its versions, whatever the note; [versions] and [version] name them. */
    const val VERSIONS = "$ROOT/versions"

    fun note(noteId: String): String = "$NOTE/$noteId"

    fun checklist(noteId: String): String = "$CHECKLIST/$noteId"

    fun versions(noteId: String): String = "$VERSIONS/$noteId"

    fun version(
        noteId: String,
        versionId: String,
    ): String = "${versions(noteId)}/$versionId"
}

/** Whether a note's load failed as the server's not found: deleted, private to another member, or never there. */
fun isNoteNotFound(cause: Exception): Boolean = (cause as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value

/** Whether a save was refused because someone saved the note since its edit started (decisions/0003). */
fun isNoteSavedSince(cause: Throwable): Boolean = (cause as? ApiProblemException)?.problem?.type == NOTE_SAVED_SINCE_PROBLEM

private const val NOTE_SAVED_SINCE_PROBLEM = "/problems/note-saved-since"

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

    override suspend fun createNote(
        title: String,
        text: String,
        checklist: List<NewChecklistItem>,
    ): Note {
        val request =
            CreateNoteRequest(
                title = title,
                text = text,
                checklist = checklist.takeIf { it.isNotEmpty() }?.map { CreateNoteRequestChecklistInner(it.text, it.indent) },
            )
        return changed(api().createNote(request).body().toNote())
    }

    override suspend fun saveNote(
        noteId: String,
        title: String,
        text: String,
        baseVersion: Int,
    ): Note {
        val saved =
            try {
                api().saveNote(noteId, SaveNoteRequest(title, text, baseVersion.toLong())).body().toNote()
            } catch (cause: ApiProblemException) {
                if (isNoteSavedSince(cause)) queryCache.refresh(NotesQueries.note(noteId))
                throw cause
            }
        // A save may make a version, or fold into the last one.
        queryCache.invalidate(NotesQueries.versions(noteId))
        return changed(saved)
    }

    override fun checklist(noteId: String): Flow<LoadState<List<ChecklistItem>>> =
        queryCache.observe(NotesQueries.checklist(noteId)) {
            api()
                .listChecklistItems(noteId)
                .body()
                .items
                .sortedBy { it.position }
                .map { it.toChecklistItem() }
        }

    override suspend fun refreshChecklist(noteId: String) = queryCache.refresh(NotesQueries.checklist(noteId))

    override suspend fun addChecklistItem(
        noteId: String,
        text: String,
        indent: Int,
        afterItemId: String?,
    ): ChecklistItem {
        // Left out, afterItemId puts the item last; the generated request leaves out a null.
        val added = api().addChecklistItem(noteId, AddChecklistItemRequest(text, indent, afterItemId)).body()
        checklistChanged(noteId)
        return ChecklistItem(
            id = added.id ?: error("The server answered a checklist item with no id"),
            noteId = added.noteId,
            text = added.text,
            indent = added.indent,
            tickedBy = added.tickedBy,
        )
    }

    override suspend fun changeChecklistItem(
        noteId: String,
        itemId: String,
        text: String?,
        indent: Int?,
    ) {
        api().changeChecklistItem(itemId, ChangeChecklistItemRequest(text, indent))
        checklistChanged(noteId)
    }

    override suspend fun tickChecklistItem(
        noteId: String,
        itemId: String,
        ticked: Boolean,
    ) {
        if (ticked) api().tickChecklistItem(itemId) else api().untickChecklistItem(itemId)
        checklistChanged(noteId)
    }

    override suspend fun moveChecklistItem(
        noteId: String,
        itemId: String,
        afterItemId: String?,
    ) {
        api().moveChecklistItem(itemId, MoveChecklistItemRequest(afterItemId))
        checklistChanged(noteId)
    }

    override suspend fun deleteChecklistItem(
        noteId: String,
        itemId: String,
    ) {
        api().deleteChecklistItem(itemId)
        checklistChanged(noteId)
    }

    override fun versions(noteId: String): Flow<LoadState<List<NoteVersionSummary>>> =
        queryCache.observe(NotesQueries.versions(noteId)) {
            api()
                .listNoteVersions(noteId)
                .body()
                .versions
                .map { it.toNoteVersionSummary() }
        }

    override suspend fun refreshVersions(noteId: String) = queryCache.refresh(NotesQueries.versions(noteId))

    override fun version(
        noteId: String,
        versionId: String,
    ): Flow<LoadState<NoteVersion>> =
        queryCache.observe(NotesQueries.version(noteId, versionId)) {
            api().getNoteVersion(noteId, versionId).body().toNoteVersion()
        }

    override suspend fun restoreNoteVersion(
        noteId: String,
        versionId: String,
    ): Note {
        val restored =
            try {
                api().restoreNoteVersion(noteId, versionId).body().toNote()
            } catch (cause: ApiProblemException) {
                // A version dropped since: the history no longer lists it.
                if (isNoteNotFound(cause)) queryCache.invalidate(NotesQueries.versions(noteId))
                throw cause
            }
        queryCache.invalidate(NotesQueries.checklist(noteId))
        queryCache.invalidate(NotesQueries.versions(noteId))
        return changed(restored)
    }

    /** The checklist, and the lists, whose cards count its items. */
    private fun checklistChanged(noteId: String) {
        queryCache.invalidate(NotesQueries.checklist(noteId))
        queryCache.invalidate(NotesQueries.NOTES)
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
