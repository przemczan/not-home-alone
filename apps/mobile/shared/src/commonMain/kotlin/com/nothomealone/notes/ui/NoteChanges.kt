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
}

/**
 * A note's actions (design 8.7) and the folders' changes, as the list and the open note both make them: each
 * sent at once in [scope], a failure coming back as a [NotesNotice.Failed], and pinning, filing and
 * archiving each followed by a notice whose Undo calls [undo].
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

    fun setArchived(
        note: NoteDetails,
        archived: Boolean,
    ) = change {
        if (archived) repository.archiveNote(note.id) else repository.unarchiveNote(note.id)
        noticeChannel.send(NotesNotice.Archived(note, archived))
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

            is NotesNotice.Failed -> {
                Unit
            }
        }

    fun recolour(
        note: NoteDetails,
        colour: NoteColour?,
    ) {
        if (colour == note.colour) return
        change { repository.recolourNote(note.id, colour) }
    }

    /** The "Share with the family" switch: on shares the note, off makes it private again. */
    fun setShared(
        note: NoteDetails,
        shared: Boolean,
    ) = change { if (shared) repository.shareNote(note.id) else repository.makeNotePrivate(note.id) }

    /** The delete dialog's "Delete the note"; [onDeleted] follows once the server deleted it. */
    fun delete(
        note: NoteDetails,
        onDeleted: suspend () -> Unit = {},
    ) = change {
        repository.deleteNote(note.id)
        onDeleted()
    }

    /** "Make the folder"; with [fileNote], the Move to folder sheet's New folder, the note is filed in it once made. */
    fun makeFolder(
        name: String,
        colour: NoteColour,
        fileNote: NoteDetails? = null,
    ) = change {
        val folder = repository.makeFolder(name, colour)
        if (fileNote != null) {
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
        change { repository.changeFolder(folder.id, name, colour) }
    }

    /** The folder delete dialog's "Delete"; its notes move to No folder. [onDeleted] follows once deleted. */
    fun deleteFolder(
        folder: NoteFolder,
        onDeleted: suspend () -> Unit = {},
    ) = change {
        repository.deleteFolder(folder.id)
        onDeleted()
    }

    private fun change(action: suspend () -> Unit) {
        scope.launch {
            try {
                action()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                noticeChannel.send(NotesNotice.Failed(exception))
            }
        }
    }
}
