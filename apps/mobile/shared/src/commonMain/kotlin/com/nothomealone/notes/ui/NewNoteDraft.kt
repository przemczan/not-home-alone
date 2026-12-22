package com.nothomealone.notes.ui

import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.checklist.DraftChecklist
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.time.Duration

/** Where a new note's draft stands, for its screen. */
data class NewNoteState(
    /** The note is being made, or was made and is about to open: the fields are off. */
    val making: Boolean = false,
    /** Making the note failed; it is tried again once the member changes something, or on Back. */
    val failed: Boolean = false,
    /** There is something to make a note of, so Save is on. */
    val hasContent: Boolean = false,
)

/**
 * A new note or checklist kept on the phone until it has content (the web's new-note-page.tsx, saved as the
 * open note is, [autosaveDelay] after typing stops, or at once from the screen's Save). Its first save makes the
 * note with the [checklist]'s items, a checklist with no title as [checklistTitle], files it in [folderId]
 * when given, and sends its id on [opened] for the note screen to take the draft's place. A draft with no
 * content makes nothing, on Back too.
 */
class NewNoteDraft(
    private val repository: NotesRepository,
    private val folderId: String?,
    private val checklistTitle: String,
    private val scope: CoroutineScope,
    /** The draft's checklist; null for a note, which has none until it is made. */
    val checklist: DraftChecklist?,
    private val autosaveDelay: Duration = NoteEditing.AUTOSAVE_DELAY,
    /** The title the draft starts with, which counts as typed. */
    val initialTitle: String = "",
) {
    private val mutableState = MutableStateFlow(NewNoteState())
    val state: StateFlow<NewNoteState> = mutableState.asStateFlow()

    private val openedChannel = Channel<String>(Channel.CONFLATED)

    /** The note was made by autosave: its id, for the note screen to open in the draft's place. */
    val opened: Flow<String> = openedChannel.receiveAsFlow()

    private val making = Mutex()
    private var autosave: Job? = null
    private var title = ""
    private var text = ""
    private var made: Note? = null
    private var leaving = false

    /** Held while a Back decides whether the screen may go, so another Back meanwhile is left out. */
    private val deciding = Mutex()

    /** A Back stayed on making the note failing; the next one leaves the draft behind. */
    private var stayedOnce = false

    init {
        if (initialTitle.isNotBlank()) change(initialTitle, text)
    }

    /** Whether there is anything to make a note of: a title, text or an item with text. */
    val hasContent: Boolean
        get() = title.isNotBlank() || text.isNotBlank() || checklist?.itemsToCreate().orEmpty().isNotEmpty()

    /** The member changed the title or the text; autosave follows once they pause. */
    fun change(
        title: String,
        text: String,
    ) {
        this.title = title
        this.text = text
        changed()
    }

    /** The member changed the draft, its checklist's items included; autosave follows once they pause. */
    fun changed() {
        stayedOnce = false
        mutableState.update { it.copy(failed = false, hasContent = hasContent) }
        autosave?.cancel()
        if (made != null || !hasContent) return
        autosave =
            scope.launch {
                delay(autosaveDelay)
                scope.launch { make() }
            }
    }

    /** Save: makes the note now, without waiting for the pause; it opens as after an autosave. */
    fun save() {
        autosave?.cancel()
        scope.launch { make() }
    }

    /**
     * Back from the draft: makes the note when it has content, after a failed autosave too, and answers
     * whether the screen may go. It stays once when making the note failed, so the member sees why; Back again
     * tries once more, then leaves the draft behind. A Back while another still makes the note answers false,
     * so two quick Backs go back once.
     */
    suspend fun mayLeave(): Boolean {
        if (!deciding.tryLock()) return false
        try {
            autosave?.cancel()
            if (made != null || !hasContent) return true
            leaving = true
            make()
            leaving = made != null
            if (leaving) return true
            val leave = stayedOnce
            stayedOnce = true
            return leave
        } finally {
            deciding.unlock()
        }
    }

    private suspend fun make() =
        making.withLock {
            if (made != null || !hasContent) return@withLock
            val items = checklist?.itemsToCreate().orEmpty()
            val trimmed = title.trim()
            val noteTitle = if (trimmed.isEmpty() && checklist != null && items.isNotEmpty()) checklistTitle else trimmed
            mutableState.update { it.copy(making = true, failed = false) }
            val note =
                try {
                    repository.createNote(title = noteTitle, text = text, checklist = items)
                } catch (cancelled: CancellationException) {
                    mutableState.update { it.copy(making = false) }
                    throw cancelled
                } catch (_: Exception) {
                    mutableState.update { it.copy(making = false, failed = true) }
                    return@withLock
                }
            made = note
            if (folderId != null) fileInFolder(note.id, folderId)
            // The fields stay off: the draft is the note now, and the note screen takes its place.
            if (!leaving) openedChannel.trySend(note.id)
        }

    private suspend fun fileInFolder(
        noteId: String,
        folderId: String,
    ) {
        try {
            repository.fileNote(noteId, folderId)
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The note is made, in No folder; the member can move it from its actions.
        }
    }
}
