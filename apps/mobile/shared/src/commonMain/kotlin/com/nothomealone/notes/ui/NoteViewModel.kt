package com.nothomealone.notes.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.LiveEventStream
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.notes.NotesEvents
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.checklist.SavedChecklist
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.coroutines.plus
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull

/** Why an open note went while the member had it open, as the web's open-note.tsx says it. */
enum class NoteGone { NoLongerShared, Deleted }

/**
 * One note, open (the note screen): the note, the member's folders for the Move to folder sheet, the members
 * who save it, the note's actions in [changes], its title and text as the member edits them in [editing], and
 * its [checklist]. A `note-hidden` for a note the member doesn't own, or a `note-deleted`, makes it
 * [NoteGone], which the screen shows in place of the note; a `note-saved` goes to [editing], which reloads
 * the note only while nothing waits to be saved, and the note loads again each time it opens. The checklist's
 * changes are sent on [appScope], so one still on its way when the member leaves the note is not lost.
 */
class NoteViewModel(
    val noteId: String,
    private val repository: NotesRepository,
    membersRepository: MembersRepository,
    liveEvents: LiveEventStream,
    permissions: Flow<NotesPermissions>,
    appScope: AppScope,
) : ViewModel() {
    val changes: NoteChanges = NoteChanges(repository, viewModelScope)

    val editing: NoteEditing = NoteEditing(noteId, repository, viewModelScope)

    // On the app's job, so leaving the note doesn't cancel a change on its way, but on the screen's thread.
    val checklist: SavedChecklist = SavedChecklist(noteId, repository, appScope + viewModelScope.coroutineContext.minusKey(Job))

    private val gone = MutableStateFlow<NoteGone?>(null)
    private val deletedChannel = Channel<Unit>(Channel.CONFLATED)

    /** The member deleted the note here: the screen goes back to the list. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    private val currentPermissions: StateFlow<NotesPermissions> =
        permissions.stateIn(viewModelScope, SharingStarted.Eagerly, NotesPermissions.None)

    val uiState: StateFlow<NoteUiState> =
        combine(
            repository.note(noteId),
            repository.folders,
            membersRepository.members,
            currentPermissions,
            gone,
        ) { note, folders, members, notesPermissions, noteGone ->
            NoteUiState(
                note = note,
                folders = (folders as? LoadState.Content)?.data.orEmpty(),
                members = (members as? LoadState.Content)?.data.orEmpty(),
                permissions = notesPermissions,
                gone = noteGone,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NoteUiState())

    init {
        viewModelScope.launch { liveEvents.events.collect(::onLiveEvent) }
        // A note opened before may have been saved or restored elsewhere since: `note-saved` leaves the note's
        // own key to the open note's [editing], so nothing loaded it again meanwhile. It loads again now, as the
        // web's note page does when it opens, the copy kept showing until it has.
        viewModelScope.launch { repository.refreshNote(noteId) }
    }

    /** "Try again" on the note. */
    suspend fun refresh() = repository.refreshNote(noteId)

    /**
     * Back from the note, from the system, the top bar or "Back to notes": whether the screen may go. A note
     * gone while open goes at once, as its changes have nowhere to be saved; otherwise what waits is saved
     * first ([NoteEditing.mayLeave]).
     */
    suspend fun mayLeave(): Boolean = gone.value != null || editing.mayLeave()

    /** The delete dialog's "Delete the note", from the open note. */
    fun onDelete(note: Note) = changes.delete(note) { deletedChannel.send(Unit) }

    private fun onLiveEvent(event: LiveEvent) {
        if (event.noteId != noteId || gone.value != null) return
        when (event.type) {
            NotesEvents.NOTE_SAVED -> {
                val note = loadedNote() ?: return
                val version = event.intField(VERSION_FIELD) ?: return
                val savedBy = event.stringField(SAVED_BY_FIELD) ?: return
                editing.onSaved(note, version, savedBy, currentPermissions.value.memberId)
            }

            NotesEvents.NOTE_DELETED -> {
                gone.value = NoteGone.Deleted
            }

            // The owner made it private themselves, on another device: it is still theirs to see. A note not
            // shown yet loads again on the event's invalidation, and Not available says it went.
            NotesEvents.NOTE_HIDDEN -> {
                val owner = ownerOf() ?: return
                if (owner != currentPermissions.value.memberId) gone.value = NoteGone.NoLongerShared
            }
        }
    }

    private fun ownerOf(): String? = loadedNote()?.ownerId

    private fun loadedNote(): Note? = (uiState.value.note as? LoadState.Content)?.data

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class NoteUiState(
    val note: LoadState<Note> = LoadState.Loading,
    val folders: List<NoteFolder> = emptyList(),
    /** Every member, removed ones too, who the Saved by banner and the conflict sheet name. */
    val members: List<Member> = emptyList(),
    val permissions: NotesPermissions = NotesPermissions.None,
    val gone: NoteGone? = null,
)

/** The note a notes event is about, by its `noteId` field. */
private val LiveEvent.noteId: String?
    get() = stringField(NOTE_ID_FIELD)

private fun LiveEvent.stringField(name: String): String? = (fields[name] as? JsonPrimitive)?.contentOrNull

private fun LiveEvent.intField(name: String): Int? = (fields[name] as? JsonPrimitive)?.intOrNull

private const val NOTE_ID_FIELD = "noteId"
private const val VERSION_FIELD = "version"
private const val SAVED_BY_FIELD = "savedBy"
