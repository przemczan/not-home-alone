package com.nothomealone.notes.ui

import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.data.isNoteSavedSince
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** The member's title and text not saved yet, and the version their edit started from (docs/notes/decisions/0003). */
data class NoteDraft(
    val title: String,
    val text: String,
    val baseVersion: Int,
)

/** Another member's save of the open note, which the Saved by banner names: who, and the version it made. */
data class OthersSave(
    val savedBy: String,
    val version: Int,
)

/** Where the open note's editing stands, for the note screen. */
data class NoteEditingState(
    /** The member's changes not saved yet; null shows the note as the server has it. */
    val draft: NoteDraft? = null,
    val saving: Boolean = false,
    /** The last save went through and nothing was typed since: the top bar says "Saved". */
    val saved: Boolean = false,
    /** A save found no title and no text. */
    val needsContent: Boolean = false,
    /** A save failed for a reason other than a newer version. */
    val saveFailed: Boolean = false,
    /** A save was refused as saved since: the conflict sheet shows, and autosave waits for its answer. */
    val conflict: Boolean = false,
    /** Keep mine as a new note is making the note. */
    val keeping: Boolean = false,
    val othersSave: OthersSave? = null,
) {
    val hasChanges: Boolean get() = draft != null
}

/**
 * The open note's title and text as the member edits them (design 8.3), as the web's note-page.tsx keeps its
 * draft, but saved [autosaveDelay] after typing stops rather than from a Save footer. Every save names the
 * version the edit started from; what is typed while a save runs stays a change, rebased on the version it
 * made. A save refused as saved since pauses autosave until the member answers the conflict (8.6) with
 * [saveMine], [keepMine] or [discard]. Saves run one at a time in [scope].
 */
class NoteEditing(
    private val noteId: String,
    private val repository: NotesRepository,
    private val scope: CoroutineScope,
    private val autosaveDelay: Duration = AUTOSAVE_DELAY,
) {
    private val mutableState = MutableStateFlow(NoteEditingState())
    val state: StateFlow<NoteEditingState> = mutableState.asStateFlow()

    private val sending = Mutex()
    private var autosave: Job? = null

    /** Held while a Back decides whether the screen may go, so another Back meanwhile is left out. */
    private val deciding = Mutex()

    /** A Back stayed on a save that needed content or failed; the next one leaves the changes behind. */
    private var stayedOnce = false

    /** The member changed the title or the text of [note], as shown; autosave follows once they pause. */
    fun change(
        note: Note,
        title: String,
        text: String,
    ) {
        stayedOnce = false
        // Typed back to the note as saved (a title saves trimmed), nothing waits.
        mutableState.update { current ->
            val baseVersion = current.draft?.baseVersion ?: note.version
            current.copy(
                draft =
                    NoteDraft(title, text, baseVersion).takeUnless {
                        title.trim() == note.title && text == note.text && baseVersion == note.version
                    },
                saved = false,
                needsContent = false,
                saveFailed = false,
            )
        }
        scheduleAutosave()
    }

    /**
     * Saves the changes now, as Back does, after any save already running. Answers whether nothing is left
     * unsaved: false while the conflict sheet waits, or when the save needed content or failed.
     */
    suspend fun saveNow(): Boolean {
        autosave?.cancel()
        if (mutableState.value.conflict) return false
        send()
        return mutableState.value.draft == null
    }

    /**
     * Back from the note: saves what waits, a change whose autosave failed too, and answers whether the screen
     * may go. It stays while the conflict sheet waits, and once when the save needed content or failed, so the
     * member sees why; Back again tries once more, then leaves those changes behind. A Back while another still
     * saves answers false, so two quick Backs go back once.
     */
    suspend fun mayLeave(): Boolean {
        if (!deciding.tryLock()) return false
        try {
            if (saveNow()) return true
            if (mutableState.value.conflict) return false
            val leave = stayedOnce
            stayedOnce = true
            return leave
        } finally {
            deciding.unlock()
        }
    }

    /**
     * Before the note's history opens over it: saves what waits, so the history holds it, and answers whether
     * it may open, which it may unless the save was refused as saved since and the conflict sheet waits.
     */
    suspend fun mayOpenHistory(): Boolean {
        saveNow()
        return !mutableState.value.conflict
    }

    /** Save mine over it:the member's changes, now from the newer [note]'s version. */
    fun saveMine(note: Note) {
        mutableState.update { current ->
            current.copy(draft = current.draft?.copy(baseVersion = note.version), conflict = false)
        }
        scope.launch { send() }
    }

    /**
     * Keep mine as a new note: makes the member's changes a private note in No folder, then hands it to
     * [onMade], which opens it; this note is left as the newer version has it.
     */
    fun keepMine(onMade: (Note) -> Unit) {
        val draft = mutableState.value.draft ?: return
        if (mutableState.value.keeping) return
        mutableState.update { it.copy(keeping = true, saveFailed = false) }
        scope.launch {
            try {
                val made = repository.createNote(title = draft.title.trim(), text = draft.text)
                mutableState.update { it.copy(draft = null, conflict = false, keeping = false) }
                onMade(made)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                mutableState.update { it.copy(keeping = false, saveFailed = true) }
            }
        }
    }

    /** Discard mine: the note shows as the server has it, the newer version after a conflict. */
    fun discard() {
        autosave?.cancel()
        mutableState.update { it.copy(draft = null, conflict = false, needsContent = false, saveFailed = false) }
    }

    /**
     * Another save of [note] reached the app (`notes.note-saved`, as the web's saved-by-banner.tsx hears it).
     * One newer than the edit's version reloads the note while nothing waits, and is left alone otherwise, so a
     * draft is never overwritten; one by another member than [memberId] shows the banner.
     */
    fun onSaved(
        note: Note,
        version: Int,
        savedBy: String,
        memberId: String?,
    ) {
        val current = mutableState.value
        if (version <= (current.draft?.baseVersion ?: note.version)) return
        if (current.draft == null) {
            scope.launch {
                try {
                    repository.refreshNote(noteId)
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    // The note's own state shows a failed load.
                }
            }
        }
        if (savedBy != memberId) mutableState.update { it.copy(othersSave = OthersSave(savedBy, version)) }
    }

    fun dismissBanner() = mutableState.update { it.copy(othersSave = null) }

    private fun scheduleAutosave() {
        autosave?.cancel()
        if (mutableState.value.draft == null || mutableState.value.conflict) return
        autosave =
            scope.launch {
                delay(autosaveDelay)
                // Its own job, so typing on doesn't cancel a save already sent.
                scope.launch { send() }
            }
    }

    private suspend fun send() =
        sending.withLock {
            val sent = mutableState.value.draft ?: return@withLock
            if (mutableState.value.conflict) return@withLock
            val title = sent.title.trim()
            if (title.isEmpty() && sent.text.isBlank()) {
                mutableState.update { it.copy(needsContent = true) }
                return@withLock
            }
            mutableState.update { it.copy(saving = true, saveFailed = false) }
            try {
                val saved = repository.saveNote(noteId, title, sent.text, sent.baseVersion)
                mutableState.update { current -> afterSave(current, sent, saved) }
            } catch (cancelled: CancellationException) {
                mutableState.update { it.copy(saving = false) }
                throw cancelled
            } catch (cause: Exception) {
                val conflict = isNoteSavedSince(cause)
                mutableState.update { it.copy(saving = false, conflict = conflict, saveFailed = !conflict) }
                return@withLock
            }
            // What was typed while it saved goes out once the member pauses again.
            if (mutableState.value.draft != null) scheduleAutosave()
        }

    private fun afterSave(
        current: NoteEditingState,
        sent: NoteDraft,
        saved: Note,
    ): NoteEditingState {
        val left = current.draft?.takeUnless { it == sent }?.copy(baseVersion = saved.version)
        return current.copy(draft = left, saving = false, saved = left == null, conflict = false)
    }

    companion object {
        /** How long after typing stops the note saves (design 8.3: "a moment"). */
        val AUTOSAVE_DELAY: Duration = 1.seconds
    }
}
