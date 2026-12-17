package com.nothomealone.notes.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.cache.LoadState
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.LiveEventStream
import com.nothomealone.notes.NotesEvents
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.data.NotesRepository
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
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/** Why an open note went while the member had it open, as the web's open-note.tsx says it. */
enum class NoteGone { NoLongerShared, Deleted }

/**
 * One note, open (the note screen): the note, the member's folders for the Move to folder sheet, and the
 * note's actions in [changes]. A `note-hidden` for a note the member doesn't own, or a `note-deleted`,
 * makes it [NoteGone], which the screen shows in place of the note.
 */
class NoteViewModel(
    val noteId: String,
    private val repository: NotesRepository,
    liveEvents: LiveEventStream,
    permissions: Flow<NotesPermissions>,
) : ViewModel() {
    val changes: NoteChanges = NoteChanges(repository, viewModelScope)

    private val gone = MutableStateFlow<NoteGone?>(null)
    private val deletedChannel = Channel<Unit>(Channel.CONFLATED)

    /** The member deleted the note here: the screen goes back to the list. */
    val deleted: Flow<Unit> = deletedChannel.receiveAsFlow()

    private val currentPermissions: StateFlow<NotesPermissions> =
        permissions.stateIn(viewModelScope, SharingStarted.Eagerly, NotesPermissions.None)

    val uiState: StateFlow<NoteUiState> =
        combine(repository.note(noteId), repository.folders, currentPermissions, gone) { note, folders, notesPermissions, noteGone ->
            NoteUiState(
                note = note,
                folders = (folders as? LoadState.Content)?.data.orEmpty(),
                permissions = notesPermissions,
                gone = noteGone,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), NoteUiState())

    init {
        viewModelScope.launch { liveEvents.events.collect(::onLiveEvent) }
    }

    /** "Try again" on the note. */
    suspend fun refresh() = repository.refreshNote(noteId)

    /** The delete dialog's "Delete the note", from the open note. */
    fun onDelete(note: Note) = changes.delete(note) { deletedChannel.send(Unit) }

    private fun onLiveEvent(event: LiveEvent) {
        if (event.noteId != noteId || gone.value != null) return
        when (event.type) {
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

    private fun ownerOf(): String? = (uiState.value.note as? LoadState.Content)?.data?.ownerId

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

data class NoteUiState(
    val note: LoadState<Note> = LoadState.Loading,
    val folders: List<NoteFolder> = emptyList(),
    val permissions: NotesPermissions = NotesPermissions.None,
    val gone: NoteGone? = null,
)

/** The note a notes event is about, by its `noteId` field. */
private val LiveEvent.noteId: String?
    get() = (fields[NOTE_ID_FIELD] as? JsonPrimitive)?.contentOrNull

private const val NOTE_ID_FIELD = "noteId"
