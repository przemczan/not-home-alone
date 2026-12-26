package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.searchNotes
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.notes_mobile_list_add_typed
import com.nothomealone.resources.notes_mobile_list_no_match
import com.nothomealone.resources.notes_mobile_list_offline_field
import com.nothomealone.resources.notes_today_start
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.TryAgainRow
import org.jetbrains.compose.resources.stringResource

/** The panels of a list of notes that aren't a note's own: its options and what they lead to. */
internal enum class NotesListPanel { Options, FolderForm, DeleteFolder }

/** Which panel of a list of notes is open: one of the list's, or one of the note held ([note]). */
@Stable
internal class NotesListPanels {
    var open: NotesListPanel? by mutableStateOf(null)
    val note: NotePanels = NotePanels()

    fun close() {
        open = null
    }
}

/**
 * The panel open over a list of notes: the held note's, then the list's [own], then what the field finds. Always call it,
 * as [notePanel].
 */
@Composable
internal fun notesListPanel(
    panels: NotesListPanels,
    find: FindText,
    notes: LoadState<List<NoteSummary>>,
    options: NoteOptions,
    time: NotesClockTime,
    title: String,
    actions: NotesListActions,
    mayAdd: Boolean,
    own: @Composable (NotesListPanel) -> DockPanel?,
): DockPanel? {
    val loaded = (notes as? LoadState.Content)?.data
    val held: NoteDetails? = loaded?.firstOrNull { it.id == panels.note.note?.id }
    val notePanel = notePanel(panels.note, held, options, timeZone = time.timeZone)
    val open = panels.open
    return when {
        notePanel != null -> notePanel
        open != null -> own(open)
        find.open && loaded != null -> foundPanel(find, loaded, options.members, panels, time, title, actions, mayAdd)
        else -> null
    }
}

/** The notes that hold what is typed, then a new note of that name when the member may add one. */
@Composable
private fun foundPanel(
    find: FindText,
    notes: List<NoteSummary>,
    members: List<Member>,
    panels: NotesListPanels,
    time: NotesClockTime,
    title: String,
    actions: NotesListActions,
    mayAdd: Boolean,
): DockPanel {
    val text = find.text
    val found = searchNotes(notes, text).take(FOUND_SHOWN)
    return DockPanel(key = "notes-found", title = title, onClose = find::close, keepsTyping = true) {
        val dock = LocalDockState.current
        found.forEach { note ->
            NoteRow(
                note = note,
                members = members,
                time = time,
                query = text,
                onOpen = {
                    find.clear()
                    dock.closeThen { actions.onOpenNote(note.id) }
                },
                onOptions = {
                    find.clear()
                    dock.closeThen { panels.note.openOptions(note) }
                },
            )
        }
        if (mayAdd) {
            OptionRow(
                text = stringResource(Res.string.notes_mobile_list_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = {
                    find.clear()
                    dock.closeThen { actions.onNewNote(text) }
                },
                modifier = Modifier.testTag("notes-add-typed"),
            )
        } else if (found.isEmpty()) {
            NoMatchText(stringResource(Res.string.notes_mobile_list_no_match))
        }
    }
}

/**
 * The field that finds a note of the list or starts one of that name, with the plus for an empty one; where the member
 * may not add ([mayAdd]) it only finds.
 */
@Composable
internal fun NotesListDockRow(
    notes: LoadState<List<NoteSummary>>,
    find: FindText,
    placeholder: String,
    newNoteLabel: String,
    mayAdd: Boolean,
    offline: Boolean,
    actions: NotesListActions,
    onOptions: (() -> Unit)?,
) {
    if (notes is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
    } else if (!mayAdd) {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = placeholder,
            onOptions = onOptions,
            maxLength = NOTE_TITLE_MAX_LENGTH,
        )
    } else {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = if (offline) stringResource(Res.string.notes_mobile_list_offline_field) else placeholder,
            sendLabel = stringResource(Res.string.notes_today_start),
            onSend = actions.onNewNote,
            onOptions = onOptions,
            fullForm = DockAction(newNoteLabel) { actions.onNewNote(null) },
            enabled = !offline,
            maxLength = NOTE_TITLE_MAX_LENGTH,
        )
    }
}
