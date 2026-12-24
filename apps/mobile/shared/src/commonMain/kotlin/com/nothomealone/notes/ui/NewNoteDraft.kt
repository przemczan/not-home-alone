package com.nothomealone.notes.ui

import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NotesRepository
import com.nothomealone.notes.ui.checklist.DraftChecklist
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** What the member picks for a note before it is made. */
data class NewNoteOptions(
    val pinned: Boolean = false,
    val folderId: String? = null,
    val colour: NoteColour? = null,
    val shared: Boolean = false,
)

/** What went wrong in the last save of a new note. */
enum class NewNoteProblem {
    /** The note isn't made: everything is still on the phone alone. */
    NotMade,

    /** The note is made, but not all its [NewNoteOptions] are set. */
    OptionsNotSet,
}

/** Where a new note's draft stands, for its screen. */
data class NewNoteState(
    val options: NewNoteOptions = NewNoteOptions(),
    /** The note is being made, or was made and the screen is about to go: nothing can change. */
    val saving: Boolean = false,
    val problem: NewNoteProblem? = null,
    /** There is something to make a note of. */
    val hasContent: Boolean = false,
)

/** Where a new note's screen goes once its draft is done with. */
sealed interface NewNoteExit {
    data class Back(
        /** A note was made, which the screen underneath says. */
        val made: Boolean,
    ) : NewNoteExit

    /** The note was kept while the member was elsewhere: it takes the draft's place. */
    data class Open(
        val noteId: String,
    ) : NewNoteExit
}

/**
 * A new note or checklist, kept on the phone until the member is done with it, or goes elsewhere. Then the note is made
 * in one request with its [checklist]'s items, one with items and no title as [checklistTitle], and its [NewNoteOptions]
 * are set one by one. A save that fails halfway goes on from there when tried again, so the note is made once. A draft
 * with no content makes nothing. Everything runs in [scope], so a save outlives the screen's composition.
 */
class NewNoteDraft(
    private val repository: NotesRepository,
    folderId: String?,
    private val checklistTitle: String,
    private val scope: CoroutineScope,
    /** Opened as "New checklist", so it starts with adding items rather than writing. */
    val isChecklist: Boolean = false,
    initialTitle: String = "",
) {
    val checklist: DraftChecklist = DraftChecklist()

    var title: String = initialTitle
        private set
    var text: String = ""
        private set

    private val mutableState =
        MutableStateFlow(NewNoteState(NewNoteOptions(folderId = folderId), hasContent = initialTitle.isNotBlank()))
    val state: StateFlow<NewNoteState> = mutableState.asStateFlow()

    private val exitChannel = Channel<NewNoteExit>(Channel.CONFLATED)

    /** Where the screen goes, once. */
    val exits: Flow<NewNoteExit> = exitChannel.receiveAsFlow()

    private val failureChannel = Channel<Exception>(Channel.BUFFERED)

    /** Each folder that couldn't be made; [notesFailureText] says why. */
    val failures: Flow<Exception> = failureChannel.receiveAsFlow()

    /** One request after another, so a note saved while its folder is being made still goes in it. */
    private val sending = Mutex()
    private var made: Note? = null

    /** What is left to set on the note [made]. */
    private val steps = ArrayDeque<suspend (noteId: String) -> Unit>()

    /** The screen goes, or is waiting for the save that decides whether it may. */
    private var leaving = false

    /** A Back stayed because the save failed; the next one leaves the draft behind. */
    private var stayedOnce = false

    /** The member changed the title or the text. */
    fun change(
        title: String,
        text: String,
    ) {
        if (title == this.title && text == this.text) return
        this.title = title
        this.text = text
        changed()
    }

    /** The member changed the draft, its checklist's items included. */
    fun changed() {
        if (made != null) return
        stayedOnce = false
        mutableState.update { it.copy(problem = null, hasContent = hasContent()) }
    }

    fun choose(change: (NewNoteOptions) -> NewNoteOptions) = mutableState.update { it.copy(options = change(it.options)) }

    /** "Make the folder" from the draft's options: the note goes in it. */
    fun makeFolder(
        name: String,
        colour: NoteColour,
    ) {
        scope.launch {
            try {
                sending.withLock {
                    val folder = repository.makeFolder(name, colour)
                    choose { it.copy(folderId = folder.id) }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failureChannel.send(exception)
            }
        }
    }

    /** Done writing, or Save: makes the note, then leaves. It stays while that fails. */
    fun done() = finish(mayAbandon = false)

    /**
     * Back: saves as [done] does, then leaves. It stays once when that fails, so the member sees why; Back again tries
     * once more, then leaves the draft behind.
     */
    fun leave() = finish(mayAbandon = true)

    /** The app, or another screen, takes this one's place: the note is made, so nothing is lost, and opens on return. */
    fun keep() {
        if (leaving) return
        scope.launch {
            if (!save() || leaving) return@launch
            val note = made ?: return@launch
            leaving = true
            exitChannel.send(NewNoteExit.Open(note.id))
        }
    }

    private fun finish(mayAbandon: Boolean) {
        if (leaving) return
        leaving = true
        scope.launch {
            if (save() || (mayAbandon && stayedOnce)) {
                exitChannel.send(NewNoteExit.Back(made = made != null))
            } else {
                leaving = false
                if (mayAbandon) stayedOnce = true
            }
        }
    }

    /** Makes the note and sets its options, or what is left of that; answers whether nothing is left to save. */
    private suspend fun save(): Boolean =
        sending.withLock {
            if (made == null && !hasContent()) return true
            mutableState.update { it.copy(saving = true, problem = null) }
            try {
                val note = made ?: make()
                while (steps.isNotEmpty()) {
                    steps.first()(note.id)
                    steps.removeFirst()
                }
                true
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                val problem = if (made == null) NewNoteProblem.NotMade else NewNoteProblem.OptionsNotSet
                mutableState.update { it.copy(saving = false, problem = problem) }
                false
            }
        }

    private suspend fun make(): Note {
        val items = checklist.itemsToCreate()
        val noteTitle = title.trim().ifEmpty { if (items.isEmpty()) "" else checklistTitle }
        val note = repository.createNote(title = noteTitle, text = text, checklist = items)
        made = note
        val options = state.value.options
        if (options.pinned) steps += { repository.pinNote(it) }
        options.colour?.let { colour -> steps += { repository.recolourNote(it, colour) } }
        if (options.shared) steps += { repository.shareNote(it) }
        // Last, as a folder deleted meanwhile would hold up the others.
        options.folderId?.let { folderId -> steps += { repository.fileNote(it, folderId) } }
        return note
    }

    private fun hasContent(): Boolean = title.isNotBlank() || text.isNotBlank() || checklist.itemsToCreate().isNotEmpty()
}
