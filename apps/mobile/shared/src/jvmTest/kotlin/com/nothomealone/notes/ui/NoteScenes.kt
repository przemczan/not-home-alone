package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHostState
import com.nothomealone.notes.NotesStates
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.ui.checklist.ChecklistNotices
import com.nothomealone.notes.ui.checklist.SavedChecklist
import com.nothomealone.notes.ui.history.NoteHistoryViewModel
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.states.OfflineGuard
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock
import kotlin.time.Instant

/** A note with a heading, bold and italic text and a list. */
internal val formattedNote =
    NotesStates.note(
        title = "Ski trip",
        text = "## Before we go\n\nPack **warm socks** and the *ski passes*.\n\n- Check the car tyres\n- Book the cabin\n- Buy snacks",
    )

/** A packing list: two of five ticked, one indented. */
internal val packingNote = NotesStates.note(title = "Packing for the mountains", text = "We leave on **Friday** at 7.")

internal val packingItems =
    listOf(
        ChecklistItem("i1", "n1", "Ski passes, printed", indent = 0, tickedBy = "m1"),
        ChecklistItem("i2", "n1", "Board games", indent = 0, tickedBy = null),
        ChecklistItem("i3", "n1", "Dobble", indent = 1, tickedBy = "m2"),
        ChecklistItem("i4", "n1", "Warm socks for everyone", indent = 0, tickedBy = null),
        ChecklistItem("i5", "n1", "Snacks for the car", indent = 0, tickedBy = null),
    )

/** An [OfflineGuard] that is offline and says so on [host]'s snackbar, with the notes' own line. */
@Composable
internal fun rememberOfflineNotesGuard(host: NotesHostState): OfflineGuard {
    val scope = rememberCoroutineScope()
    val message = stringResource(Res.string.notes_list_offline)
    return remember(host) { OfflineGuard(MutableStateFlow(true), scope) { host.snackbar.show(message) } }
}

/** The open note as [NoteScreen] draws it, without its view model, its checklist on [repository]. */
@Composable
internal fun NoteScene(
    host: NotesHostState,
    repository: FakeNotesRepository,
    uiState: NoteUiState,
    editingState: NoteEditingState = NoteEditingState(),
    guard: OfflineGuard = host.guard,
    actions: NoteScreenActions = NoteScreenActions(),
    mode: NoteMode = remember { NoteMode() },
    onOpenVersion: (versionId: String) -> Unit = {},
    onDelete: (NoteDetails) -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val checklist = remember(repository) { SavedChecklist("n1", repository, scope) }
    ChecklistNotices(checklist, host.snackbar)
    NoteScreenContent(
        uiState = uiState,
        editingState = editingState,
        checklist = checklist,
        options =
            NoteOptions(
                folders = uiState.folders,
                members = uiState.members,
                permissions = uiState.permissions,
                changes = host.changes,
                guard = guard,
                noteLink = { "" },
                snackbar = host.snackbar,
                navigator = host.navigator,
                itemActionRouter = host.itemActionRouter,
                onOpenVersion = { _, versionId -> onOpenVersion(versionId) },
                onDelete = onDelete,
                historyOf = { noteId ->
                    remember {
                        NoteHistoryViewModel(noteId, repository, NotesStates.membersRepository, flowOf(uiState.permissions))
                    }
                },
            ),
        actions = actions,
        mode = mode,
        timeZone = TimeZone.UTC,
        clock = NotesClock,
    )
}

/** Stands at [NotesStates.NOW]. */
internal object NotesClock : Clock {
    override fun now(): Instant = NotesStates.NOW
}
