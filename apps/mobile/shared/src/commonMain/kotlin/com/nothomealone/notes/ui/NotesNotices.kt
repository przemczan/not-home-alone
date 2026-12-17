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
import com.nothomealone.resources.notes_untitled
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getString

/**
 * Shows each of [changes]' notices on [snackbar] (design 8.7): "<title> pinned." or unpinned, "<title> moved
 * to <folder>.", "<title> archived." or back in the notes, each with Undo, which calls [NoteChanges.undo];
 * a failed change says the server refused it or couldn't be reached.
 */
@Composable
internal fun NotesNotices(
    changes: NoteChanges,
    snackbar: SnackbarHostState,
) {
    LaunchedEffect(changes, snackbar) {
        changes.notices.collect { notice ->
            launch {
                when (notice) {
                    is NotesNotice.Failed -> {
                        snackbar.show(getString(notesFailureText(notice.cause)))
                    }

                    is NotesNotice.Pinned -> {
                        val text = if (notice.pinned) Res.string.notes_actions_pinned else Res.string.notes_actions_unpinned
                        offerUndo(snackbar, getString(text, titleOf(notice.note)), changes, notice)
                    }

                    is NotesNotice.Moved -> {
                        val folder = notice.folderName ?: getString(Res.string.notes_filing_no_folder)
                        offerUndo(snackbar, getString(Res.string.notes_actions_moved, titleOf(notice.note), folder), changes, notice)
                    }

                    is NotesNotice.Archived -> {
                        val text = if (notice.archived) Res.string.notes_filing_archived else Res.string.notes_filing_unarchived
                        offerUndo(snackbar, getString(text, titleOf(notice.note)), changes, notice)
                    }
                }
            }
        }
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
