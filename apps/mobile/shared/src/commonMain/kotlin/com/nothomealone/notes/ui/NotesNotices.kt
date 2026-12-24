package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.notes_actions_moved
import com.nothomealone.resources.notes_actions_pinned
import com.nothomealone.resources.notes_actions_unpinned
import com.nothomealone.resources.notes_filing_archived
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_filing_unarchived
import com.nothomealone.resources.notes_filing_undo
import com.nothomealone.resources.notes_mobile_conflict_kept_both
import com.nothomealone.resources.notes_mobile_folder_deleted
import com.nothomealone.resources.notes_mobile_folder_made
import com.nothomealone.resources.notes_mobile_folder_saved
import com.nothomealone.resources.notes_mobile_history_restored_notice
import com.nothomealone.resources.notes_mobile_note_colour_saved
import com.nothomealone.resources.notes_mobile_note_deleted
import com.nothomealone.resources.notes_mobile_note_saved_new
import com.nothomealone.resources.notes_untitled
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString

/**
 * Says each of [changes]' notices on [snackbar], with Undo for what can be undone ([NoteChanges.undo]); a failed change
 * says the server refused it or couldn't be reached. It also says what a screen that closed left in [carried], those
 * this screen [accepts].
 */
@Composable
internal fun NotesNotices(
    changes: NoteChanges,
    snackbar: SnackbarHostState,
    carried: CarriedNotices,
    accepts: (NotesNotice) -> Boolean,
) {
    LaunchedEffect(changes, snackbar, carried) {
        merge(changes.notices, carried.taken(accepts)).collect { notice ->
            launch {
                val message = messageOf(notice)
                if (notice.canUndo) offerUndo(snackbar, message, changes, notice) else snackbar.show(message)
            }
        }
    }
}

private val NotesNotice.canUndo: Boolean
    get() =
        when (this) {
            is NotesNotice.Pinned, is NotesNotice.Moved, is NotesNotice.Archived, is NotesNotice.Recoloured, is NotesNotice.Restored -> {
                true
            }

            is NotesNotice.Failed,
            is NotesNotice.Deleted,
            NotesNotice.Made,
            is NotesNotice.KeptBoth,
            is NotesNotice.FolderMade,
            is NotesNotice.FolderSaved,
            is NotesNotice.FolderDeleted,
            -> {
                false
            }
        }

private suspend fun messageOf(notice: NotesNotice): String =
    when (notice) {
        is NotesNotice.Failed -> {
            getString(notesFailureText(notice.cause))
        }

        is NotesNotice.Pinned -> {
            val text = if (notice.pinned) Res.string.notes_actions_pinned else Res.string.notes_actions_unpinned
            getString(text, titleOf(notice.note))
        }

        is NotesNotice.Moved -> {
            val folder = notice.folderName ?: getString(Res.string.notes_filing_no_folder)
            getString(Res.string.notes_actions_moved, titleOf(notice.note), folder)
        }

        is NotesNotice.Archived -> {
            val text = if (notice.archived) Res.string.notes_filing_archived else Res.string.notes_filing_unarchived
            getString(text, titleOf(notice.note))
        }

        is NotesNotice.Recoloured -> {
            getString(Res.string.notes_mobile_note_colour_saved)
        }

        is NotesNotice.Deleted -> {
            getString(Res.string.notes_mobile_note_deleted, titleOf(notice.note))
        }

        NotesNotice.Made -> {
            getString(Res.string.notes_mobile_note_saved_new)
        }

        is NotesNotice.KeptBoth -> {
            getString(Res.string.notes_mobile_conflict_kept_both)
        }

        is NotesNotice.Restored -> {
            getString(Res.string.notes_mobile_history_restored_notice, notice.savedAt)
        }

        is NotesNotice.FolderMade -> {
            getString(Res.string.notes_mobile_folder_made, notice.name)
        }

        is NotesNotice.FolderSaved -> {
            getString(Res.string.notes_mobile_folder_saved, notice.name)
        }

        is NotesNotice.FolderDeleted -> {
            getString(Res.string.notes_mobile_folder_deleted, notice.name)
        }
    }

private suspend fun offerUndo(
    snackbar: SnackbarHostState,
    message: String,
    changes: NoteChanges,
    notice: NotesNotice,
) {
    val result = snackbar.show(message, actionLabel = getString(Res.string.notes_filing_undo))
    if (result == SnackbarResult.ActionPerformed) changes.undo(notice)
}

private suspend fun titleOf(note: NoteDetails): String = note.title.ifBlank { getString(Res.string.notes_untitled) }

/** Why a change failed: the web's "That didn't work. Try again." for a refusal, else that the server is out of reach. */
internal fun notesFailureText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
