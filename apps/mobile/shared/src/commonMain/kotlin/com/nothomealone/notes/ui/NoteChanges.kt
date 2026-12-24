package com.nothomealone.notes.ui

import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch

/** A snackbar on the notes' screens. */
sealed interface NotesNotice {
    /** A change failed: the server refused it or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : NotesNotice

    /** [note] was pinned, or unpinned: Undo turns it back. */
    data class Pinned(
        val note: NoteDetails,
        val pinned: Boolean,
    ) : NotesNotice

    /** [note] was filed in [folderName], null for No folder: Undo files it back where it was. */
    data class Moved(
        val note: NoteDetails,
        val folderName: String?,
    ) : NotesNotice

    /** [note] was archived, or unarchived: Undo turns it back, as the web's use-archive-with-undo. */
    data class Archived(
        val note: NoteDetails,
        val archived: Boolean,
    ) : NotesNotice

    /** [note] has another colour than it had: Undo gives that back. */
    data class Recoloured(
        val note: NoteDetails,
    ) : NotesNotice

    /** [note] was deleted for good. */
    data class Deleted(
        val note: NoteDetails,
    ) : NotesNotice

    /** A note written on its own screen was made. */
    data object Made : NotesNotice

    /** After a refused save, what the member wrote was kept as the new note [noteId], beside the other one. */
    data class KeptBoth(
        val noteId: String,
    ) : NotesNotice

    /** The version saved [savedAt], as the member reads it, was restored: Undo restores [undoVersionId], the one before. */
    data class Restored(
        val noteId: String,
        val savedAt: String,
        val undoVersionId: String,
    ) : NotesNotice

    data class FolderMade(
        val name: String,
    ) : NotesNotice

    data class FolderSaved(
        val name: String,
    ) : NotesNotice

    data class FolderDeleted(
        val name: String,
    ) : NotesNotice
}

/**
 * A note's actions and the folders' changes, as the list and the open note both make them: each sent at once in
 * [scope], a failure coming back as a [NotesNotice.Failed], and what can be undone followed by a notice whose Undo
 * calls [undo].
 */
class NoteChanges(
    private val repository: NotesRepository,
    private val scope: CoroutineScope,
) {
    private val noticeChannel = Channel<NotesNotice>(Channel.BUFFERED)

    val notices: Flow<NotesNotice> = noticeChannel.receiveAsFlow()

    fun setPinned(
        note: NoteDetails,
        pinned: Boolean,
    ) = change {
        if (pinned) repository.pinNote(note.id) else repository.unpinNote(note.id)
        noticeChannel.send(NotesNotice.Pinned(note, pinned))
    }

    /** Files [note] in [folder], or in No folder for null; the folder it is in already sends nothing. */
    fun file(
        note: NoteDetails,
        folder: NoteFolder?,
    ) {
        if (folder?.id == note.folderId) return
        change {
            repository.fileNote(note.id, folder?.id)
            noticeChannel.send(NotesNotice.Moved(note, folder?.name))
        }
    }

    /** Archives [note] or brings it back; [onDone] gets the notice once the server did, for a screen that closes with it. */
    fun setArchived(
        note: NoteDetails,
        archived: Boolean,
        onDone: suspend (NotesNotice) -> Unit = noticeChannel::send,
    ) = change {
        if (archived) repository.archiveNote(note.id) else repository.unarchiveNote(note.id)
        onDone(NotesNotice.Archived(note, archived))
    }

    /** Undo on a notice: turns the change back, quietly. */
    fun undo(notice: NotesNotice) =
        when (notice) {
            is NotesNotice.Pinned -> {
                change { if (notice.pinned) repository.unpinNote(notice.note.id) else repository.pinNote(notice.note.id) }
            }

            is NotesNotice.Moved -> {
                change { repository.fileNote(notice.note.id, notice.note.folderId) }
            }

            is NotesNotice.Archived -> {
                change { if (notice.archived) repository.unarchiveNote(notice.note.id) else repository.archiveNote(notice.note.id) }
            }

            is NotesNotice.Recoloured -> {
                change { repository.recolourNote(notice.note.id, notice.note.colour) }
            }

            is NotesNotice.Restored -> {
                change { repository.restoreNoteVersion(notice.noteId, notice.undoVersionId) }
            }

            is NotesNotice.Failed,
            is NotesNotice.Deleted,
            NotesNotice.Made,
            is NotesNotice.KeptBoth,
            is NotesNotice.FolderMade,
            is NotesNotice.FolderSaved,
            is NotesNotice.FolderDeleted,
            -> {
                Unit
            }
        }

    fun recolour(
        note: NoteDetails,
        colour: NoteColour?,
    ) {
        if (colour == note.colour) return
        change {
            repository.recolourNote(note.id, colour)
            noticeChannel.send(NotesNotice.Recoloured(note))
        }
    }

    /** The "Share with the family" switch: on shares the note, off makes it private again; [onFailed] turns it back. */
    fun setShared(
        note: NoteDetails,
        shared: Boolean,
        onFailed: () -> Unit = {},
    ) = change(onFailed) { if (shared) repository.shareNote(note.id) else repository.makeNotePrivate(note.id) }

    /** Deletes [note] for good; [onDeleted] gets the notice once the server did, for a screen that closes with it. */
    fun delete(
        note: NoteDetails,
        onDeleted: suspend (NotesNotice) -> Unit = noticeChannel::send,
    ) = change {
        repository.deleteNote(note.id)
        onDeleted(NotesNotice.Deleted(note))
    }

    /** "Make the folder"; with [fileNote], as from the folder panel, the note is filed in it once made. */
    fun makeFolder(
        name: String,
        colour: NoteColour,
        fileNote: NoteDetails? = null,
    ) = change {
        val folder = repository.makeFolder(name, colour)
        if (fileNote == null) {
            noticeChannel.send(NotesNotice.FolderMade(folder.name))
        } else {
            repository.fileNote(fileNote.id, folder.id)
            noticeChannel.send(NotesNotice.Moved(fileNote, folder.name))
        }
    }

    fun changeFolder(
        folder: NoteFolder,
        name: String,
        colour: NoteColour,
    ) {
        if (name == folder.name && colour == folder.colour) return
        change {
            repository.changeFolder(folder.id, name, colour)
            noticeChannel.send(NotesNotice.FolderSaved(name))
        }
    }

    /** Deletes [folder], whose notes stay in no folder; [onDeleted] gets the notice, as its screen closes with it. */
    fun deleteFolder(
        folder: NoteFolder,
        onDeleted: suspend (NotesNotice) -> Unit,
    ) = change {
        repository.deleteFolder(folder.id)
        onDeleted(NotesNotice.FolderDeleted(folder.name))
    }

    private fun change(
        onFailed: () -> Unit = {},
        action: suspend () -> Unit,
    ) {
        scope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                onFailed()
                noticeChannel.send(NotesNotice.Failed(exception))
            }
        }
    }
}
