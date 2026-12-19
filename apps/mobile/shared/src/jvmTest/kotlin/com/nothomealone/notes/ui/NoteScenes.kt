package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.checklist.SavedChecklist
import com.nothomealone.notes.ui.editor.SaveConflictSheet
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.states.OfflineGuard
import kotlinx.coroutines.flow.MutableStateFlow
import org.jetbrains.compose.resources.stringResource

/** A note with a heading, bold and italic text and a list, as on design 8.3. */
internal val formattedNote =
    NotesStates.note(
        title = "Ski trip",
        text = "## Before we go\n\nPack **warm socks** and the *ski passes*.\n\n- Check the car tyres\n- Book the cabin\n- Buy snacks",
    )

/** A packing list as on design 8.4: two of five ticked, one indented. */
internal val packingNote = NotesStates.note(title = "Packing for the mountains", text = "We leave on **Friday** at 7.")

internal val packingItems =
    listOf(
        ChecklistItem("i1", "n1", "Ski passes, printed", indent = 0, tickedBy = "m1"),
        ChecklistItem("i2", "n1", "Board games", indent = 0, tickedBy = null),
        ChecklistItem("i3", "n1", "Dobble", indent = 1, tickedBy = "m2"),
        ChecklistItem("i4", "n1", "Warm socks for everyone", indent = 0, tickedBy = null),
        ChecklistItem("i5", "n1", "Snacks for the car", indent = 0, tickedBy = null),
    )

/** The member's name as the note screen gives it, from [NotesStates.members]. */
internal fun memberName(id: String): String = NotesStates.members.firstOrNull { it.id == id }?.displayName ?: "Someone"

/** An [OfflineGuard] that is offline and says so on [host]'s snackbar, with the notes' own line. */
@Composable
internal fun rememberOfflineNotesGuard(host: NotesHostState): OfflineGuard {
    val scope = rememberCoroutineScope()
    val message = stringResource(Res.string.notes_list_offline)
    return remember(host) { OfflineGuard(MutableStateFlow(true), scope) { host.snackbar.show(message) } }
}

/**
 * The open note as [NoteScreen] draws it, without its view model: [NoteScreenContent] with [NoteBody] and the
 * save status, its checklist on [repository], and [SaveConflictSheet] over it while [editingState] has a conflict.
 */
@Composable
internal fun NoteScene(
    host: NotesHostState,
    repository: FakeNotesRepository,
    note: Note,
    editingState: NoteEditingState = NoteEditingState(),
    permissions: NotesPermissions = NotesStates.owner,
    guard: OfflineGuard = host.guard,
    onBack: () -> Unit = {},
    onChange: (title: String, text: String) -> Unit = { _, _ -> },
    onDismissBanner: () -> Unit = {},
    onSaveMine: () -> Unit = {},
    onKeepMine: () -> Unit = {},
    onDiscardMine: () -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val checklist = remember(repository) { SavedChecklist(note.id, repository, scope) }
    NoteScreenContent(
        uiState = NotesStates.noteState(note = note, permissions = permissions),
        changes = host.changes,
        guard = guard,
        snackbar = host.snackbar,
        navigator = host.navigator,
        itemActionRouter = host.itemActionRouter,
        noteLink = { "" },
        onBack = onBack,
        onRefresh = {},
        onDelete = {},
        status = { NoteSaveStatus(editingState) },
        body = { loaded ->
            NoteBody(
                note = loaded,
                editingState = editingState,
                canEdit = permissions.canEdit,
                checklist = checklist,
                guard = guard,
                memberName = ::memberName,
                onChange = onChange,
                onDismissBanner = onDismissBanner,
            )
        },
    )
    SaveConflictSheet(
        visible = editingState.conflict,
        note = note,
        savedByName = memberName(note.updatedBy),
        busy = null,
        onSaveMine = onSaveMine,
        onKeepMine = onKeepMine,
        onDiscardMine = onDiscardMine,
    )
}
