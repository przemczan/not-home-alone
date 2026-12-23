package com.nothomealone.notes.ui.history

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.NotesRoute
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NoteVersion
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.notes.ui.checklist.ChecklistRowActions
import com.nothomealone.notes.ui.checklist.checklistSection
import com.nothomealone.notes.ui.editor.MarkdownView
import com.nothomealone.notes.ui.notesFailureText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_history_not_found
import com.nothomealone.resources.notes_history_restore
import com.nothomealone.resources.notes_history_title
import com.nothomealone.resources.notes_history_version_load_failed
import com.nothomealone.resources.notes_list_load_failed_hint
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_mobile_history_kept
import com.nothomealone.resources.notes_mobile_history_now
import com.nothomealone.resources.notes_mobile_history_open_note
import com.nothomealone.resources.notes_mobile_history_saved_by
import com.nothomealone.resources.notes_mobile_note_getting
import com.nothomealone.resources.notes_mobile_note_gone_text
import com.nothomealone.resources.notes_mobile_note_gone_title
import com.nothomealone.resources.notes_note_back_to_notes
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/**
 * One version of a note, opened from its history: [NoteVersionContent] wired to [viewModel]. A restore goes back to the
 * screen it was opened from, which says so with Undo.
 */
@Composable
fun NoteVersionScreen(
    noteId: String,
    versionId: String,
    navigator: ShellNavigator,
    viewModel: NoteVersionViewModel = koinViewModel(key = "note-version-$versionId") { parametersOf(noteId, versionId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    LaunchedEffect(viewModel, snackbar) {
        viewModel.failures.collect { cause -> launch { snackbar.show(getString(notesFailureText(cause))) } }
    }
    NoteVersionContent(
        uiState = uiState,
        guard = guard,
        snackbar = snackbar,
        actions =
            NoteVersionActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRestore = { savedAt -> viewModel.restore(savedAt, onRestored = navigator::back) },
                // Opened from the list, there is no note beneath to go back to.
                onOpenNote = { if (!navigator.backTo(NoteRoute(noteId))) navigator.replace(NoteRoute(noteId)) },
                onOpenNotes = { if (!navigator.backTo(NotesRoute)) navigator.back() },
            ),
    )
}

/** What the version's controls do: [NoteVersionScreen] wires them; tests pass those they follow. */
internal class NoteVersionActions(
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    /** Gets when the version was saved, as the header says it. */
    val onRestore: (savedAt: String) -> Unit = {},
    val onOpenNote: () -> Unit = {},
    val onOpenNotes: () -> Unit = {},
)

/**
 * The version as drawn from [uiState]: when it was saved in the header, then its text, with what the note no longer has
 * marked, and its checklist, both only to read. Where there is nothing to restore, the wide button opens the note.
 */
@Composable
internal fun NoteVersionContent(
    uiState: NoteVersionUiState,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    actions: NoteVersionActions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
) {
    val offline by guard.isOffline.collectAsState()
    val summary = uiState.summary
    val now = remember(summary) { clock.now() }
    val title = summary?.let { versionTime(it.savedAt, now, timeZone) } ?: stringResource(Res.string.notes_history_title)
    val shown = uiState.shown
    val noteGone = uiState.note.isNotFound()
    val gone = noteGone || uiState.version.isNotFound()
    ScreenLayout(
        title = title,
        status =
            if (gone) {
                null
            } else {
                loadedStatus(shown, offline, timeZone, Res.string.notes_mobile_note_getting) {
                    ScreenStatus(savedStatus(it.summary, uiState))
                }
            },
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar) {
                when {
                    noteGone -> {
                        OpenRow(stringResource(Res.string.notes_note_back_to_notes), actions.onOpenNotes)
                    }

                    gone || (shown is LoadState.Content && !uiState.mayRestore) -> {
                        OpenRow(stringResource(Res.string.notes_mobile_history_open_note), actions.onOpenNote)
                    }

                    shown is LoadState.Error -> {
                        TryAgainRow(actions.onRefresh)
                    }

                    else -> {
                        DockButtonRow(
                            text = stringResource(Res.string.notes_history_restore),
                            icon = Res.drawable.ic_history,
                            onClick = { guard.guard { actions.onRestore(title) } },
                            enabled = shown is LoadState.Content,
                            busy = uiState.restoring,
                            modifier = Modifier.testTag("note-version-restore"),
                        )
                    }
                }
            }
        },
    ) { padding ->
        when {
            gone -> {
                GoneMessage(noteGone, padding)
            }

            shown is LoadState.Content -> {
                RefreshableLists(onRefresh = actions.onRefresh) {
                    VersionParts(shown.data, noteText = uiState.loadedNote?.text, padding)
                }
            }

            shown is LoadState.Error -> {
                ScreenMessage(
                    icon = Res.drawable.ic_history,
                    title = stringResource(Res.string.notes_history_version_load_failed),
                    text = stringResource(Res.string.notes_list_load_failed_hint),
                    padding = padding,
                )
            }

            else -> {
                LoadingRows(modifier = Modifier.padding(padding))
            }
        }
    }
}

/** "Sitter notes · saved by Ola", with the title the version had, or that it is the note as it is now. */
@Composable
private fun savedStatus(
    summary: NoteVersionSummary,
    uiState: NoteVersionUiState,
): String {
    val saver = uiState.members.find { it.id == summary.savedBy }
    if (uiState.isCurrent) return stringResource(Res.string.notes_mobile_history_now, saverName(saver, uiState.permissions.memberId))
    val title = summary.title.ifBlank { stringResource(Res.string.notes_untitled) }
    // "saved by You" doesn't read, so here the member has their name too.
    return stringResource(Res.string.notes_mobile_history_saved_by, title, saverName(saver, viewerId = null))
}

@Composable
private fun VersionParts(
    version: NoteVersion,
    noteText: String?,
    padding: PaddingValues,
) {
    val items =
        remember(version) {
            version.checklistItems.mapIndexed { index, item ->
                // A version keeps that an item was ticked, not by whom.
                ChecklistItem("$index", version.summary.id, item.text, item.indent, tickedBy = "".takeIf { item.ticked })
            }
        }
    LazyColumn(contentPadding = padding, modifier = Modifier.fillMaxSize()) {
        if (version.text.isNotBlank()) {
            item(key = "text") {
                MarkdownView(
                    markdown = version.text,
                    comparedWith = noteText,
                    modifier =
                        Modifier
                            .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2)
                            .fillMaxWidth()
                            .testTag("note-version-text"),
                )
            }
        }
        checklistSection(
            state = LoadState.Content(items, version.summary.savedAt),
            member = { null },
            actions = ChecklistRowActions(onRetry = {}, onTick = null, onOpen = null),
        )
    }
}

/** The version left the history, or the note was deleted or made private. */
@Composable
private fun GoneMessage(
    noteGone: Boolean,
    padding: PaddingValues,
) = ScreenMessage(
    icon = if (noteGone) Res.drawable.ic_lock else Res.drawable.ic_history,
    title = stringResource(if (noteGone) Res.string.notes_mobile_note_gone_title else Res.string.notes_history_not_found),
    text = stringResource(if (noteGone) Res.string.notes_mobile_note_gone_text else Res.string.notes_mobile_history_kept),
    padding = padding,
)

@Composable
private fun OpenRow(
    text: String,
    onClick: () -> Unit,
) = DockButtonRow(
    text = text,
    icon = Res.drawable.ic_notebook_pen,
    onClick = onClick,
    modifier = Modifier.testTag("note-version-leave"),
)
