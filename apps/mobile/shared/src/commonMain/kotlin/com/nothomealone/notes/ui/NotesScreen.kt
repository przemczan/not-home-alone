package com.nothomealone.notes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoFolderRoute
import com.nothomealone.notes.NoteFolderRoute
import com.nothomealone.notes.NoteHistoryRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.NotesArchiveRoute
import com.nothomealone.notes.NotesRoute
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.data.searchNotes
import com.nothomealone.notes.ui.components.FolderChip
import com.nothomealone.notes.ui.components.FolderFormSheet
import com.nothomealone.notes.ui.components.NEW_FOLDER_COLOUR
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_folder_plus
import com.nothomealone.resources.ic_inbox
import com.nothomealone.resources.ic_list_plus
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_search
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.notes_filing_archive
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_folders_label
import com.nothomealone.resources.notes_folders_make
import com.nothomealone.resources.notes_folders_new
import com.nothomealone.resources.notes_folders_new_title
import com.nothomealone.resources.notes_list_close_search
import com.nothomealone.resources.notes_list_empty
import com.nothomealone.resources.notes_list_empty_title
import com.nothomealone.resources.notes_list_empty_view_only
import com.nothomealone.resources.notes_list_load_failed
import com.nothomealone.resources.notes_list_new_checklist
import com.nothomealone.resources.notes_list_new_note
import com.nothomealone.resources.notes_list_no_matches
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_list_search
import com.nothomealone.resources.notes_list_title
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.TabRootTopBar
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.ScreenState
import com.nothomealone.states.offlineDisabled
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Design 8.1, Notes' root, opened from More: [NotesContent] wired to [viewModel], its notices shown as
 * snackbars, and its cards, folders and New note buttons pushing their screens.
 */
@Composable
fun NotesScreen(
    navigator: ShellNavigator,
    viewModel: NotesListViewModel = koinViewModel(key = "notes-all") { parametersOf(NotesPlace.All) },
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    NotesNotices(changes = viewModel.changes, snackbar = snackbar)
    NotesContent(
        uiState = uiState,
        changes = viewModel.changes,
        guard = guard,
        snackbar = snackbar,
        now = clock.now(),
        actions =
            NotesListActions(
                onRefresh = viewModel::refresh,
                onOpenNote = { navigator.push(NoteRoute(it)) },
                onOpenPlace = { navigator.push(routeOf(it)) },
                onNewNote = { navigator.push(NewNoteRoute()) },
                onNewChecklist = { navigator.push(NewNoteRoute(checklist = true)) },
                onHistory = { navigator.push(NoteHistoryRoute(it.id)) },
                noteLink = rememberNoteLink(),
            ),
    )
}

/** What the notes screens' controls do: the screens wire them; tests pass only those they follow. */
internal class NotesListActions(
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onBack: () -> Unit = {},
    val onOpenNote: (String) -> Unit = {},
    val onOpenPlace: (NotesPlace) -> Unit = {},
    /** New note, made in the folder shown, if any. */
    val onNewNote: () -> Unit = {},
    val onNewChecklist: () -> Unit = {},
    /** History in a card's actions; left out, the action doesn't show. */
    val onHistory: ((NoteDetails) -> Unit)? = null,
    /** The address Copy link copies. */
    val noteLink: (NoteDetails) -> String = { "" },
)

private fun routeOf(place: NotesPlace): Any =
    when (place) {
        is NotesPlace.Folder -> NoteFolderRoute(place.folderId)
        NotesPlace.NoFolder -> NoFolderRoute
        NotesPlace.Archive -> NotesArchiveRoute
        NotesPlace.All -> NotesRoute
    }

/**
 * Every note not archived, as drawn from [uiState] (design 8.1): the member's folders in a strip that scrolls
 * sideways, with No folder, Archive and New folder at its end, then the pinned notes and the others, each card
 * opening its note and its long-press its actions (8.7). Search filters the loaded notes on the phone. With
 * edit, New checklist in the top bar and the New note button; with no notes yet, the empty state (11.5).
 * Offline (11.9), every change goes through [guard], which says why it can't be made.
 */
@Composable
internal fun NotesContent(
    uiState: NotesListUiState,
    changes: NoteChanges,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    now: Instant,
    actions: NotesListActions,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    val offline by guard.isOffline.collectAsState()
    val noteActions = rememberNoteActionsState()
    val newFolderSheet = rememberBottomSheetState()
    var searching by rememberSaveable { mutableStateOf(false) }
    val query = rememberTextFieldState()
    val canEdit = uiState.permissions.canEdit
    val openNewFolder = { guard.guard { scope.launch { newFolderSheet.show() } } }
    val noNotes = (uiState.notes as? LoadState.Content)?.data?.isEmpty() == true
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TabRootTopBar(
                title = stringResource(Res.string.notes_list_title),
                actions = {
                    val searchLabel = if (searching) Res.string.notes_list_close_search else Res.string.notes_list_search
                    IconButton(
                        icon = if (searching) Res.drawable.ic_x else Res.drawable.ic_search,
                        contentDescription = stringResource(searchLabel),
                        onClick = {
                            if (searching) query.clearText()
                            searching = !searching
                        },
                        modifier = Modifier.testTag("notes-search"),
                    )
                    if (canEdit) {
                        IconButton(
                            icon = Res.drawable.ic_list_plus,
                            contentDescription = stringResource(Res.string.notes_list_new_checklist),
                            onClick = { guard.guard(actions.onNewChecklist) },
                            modifier = Modifier.testTag("notes-new-checklist").offlineDisabled(offline),
                        )
                    }
                },
            )
            if (searching) NotesSearchField(query)
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.notes,
                    errorTitle = stringResource(Res.string.notes_list_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { NotesSkeleton() },
                    isEmpty = { it.isEmpty() && !searching },
                    empty = {
                        RefreshableLists(onRefresh = actions.onRefresh) {
                            NoNotes(
                                folders = uiState.loadedFolders,
                                canEdit = canEdit,
                                offline = offline,
                                onNewNote = { guard.guard(actions.onNewNote) },
                                onOpenPlace = actions.onOpenPlace,
                                onNewFolder = openNewFolder,
                            )
                        }
                    },
                ) { notes ->
                    val searched = searchNotes(notes, query.text.toString())
                    val filtering = query.text.isNotBlank()
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = NOTES_FAB_ROOM),
                        ) {
                            if (!filtering) {
                                item(key = "folders") {
                                    Column {
                                        NotesSectionTitle(Res.string.notes_folders_label)
                                        FolderStrip(
                                            folders = uiState.loadedFolders,
                                            offline = offline,
                                            onOpenPlace = actions.onOpenPlace,
                                            onNewFolder = openNewFolder,
                                        )
                                    }
                                }
                            }
                            if (filtering && searched.isEmpty()) {
                                item(key = "no-matches") { NoMatches() }
                            }
                            noteCards(
                                notes = searched,
                                members = uiState.members,
                                now = now,
                                onOpen = { actions.onOpenNote(it.id) },
                                onActions = noteActions::open,
                            )
                        }
                    }
                }
                if (canEdit && !noNotes) {
                    ExtendedFab(
                        icon = Res.drawable.ic_plus,
                        text = stringResource(Res.string.notes_list_new_note),
                        onClick = { guard.guard(actions.onNewNote) },
                        modifier =
                            Modifier
                                .align(Alignment.BottomEnd)
                                .padding(NhaSpacing.space4)
                                .testTag("notes-fab")
                                .offlineDisabled(offline),
                    )
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        NoteActionsSheet(
            state = noteActions,
            folders = uiState.loadedFolders,
            permissions = uiState.permissions,
            changes = changes,
            guard = guard,
            noteLink = actions.noteLink,
            snackbar = snackbar,
            onDelete = { changes.delete(it) },
            onHistory = actions.onHistory,
        )
        FolderFormSheet(
            state = newFolderSheet,
            title = stringResource(Res.string.notes_folders_new_title),
            confirmLabel = stringResource(Res.string.notes_folders_make),
            initialName = "",
            initialColour = NEW_FOLDER_COLOUR,
            guard = guard,
            onSave = { name, colour -> changes.makeFolder(name, colour) },
        )
    }
}

@Composable
private fun NotesSearchField(query: TextFieldState) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(focus) { focus.requestFocus() }
    val label = stringResource(Res.string.notes_list_search)
    Box(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2)) {
        Input(
            state = query,
            modifier = Modifier.fillMaxWidth().focusRequester(focus).testTag("notes-search-field"),
            placeholder = label,
            leadingIcon = Res.drawable.ic_search,
            contentDescription = label,
        )
    }
}

/** The folder strip (`.notes-folders`): the member's folders, then No folder, Archive and New folder. */
@Composable
private fun FolderStrip(
    folders: List<NoteFolder>,
    offline: Boolean,
    onOpenPlace: (NotesPlace) -> Unit,
    onNewFolder: () -> Unit,
) {
    LazyRow(
        modifier = Modifier.fillMaxWidth(),
        contentPadding = PaddingValues(start = NhaSpacing.space4, end = NhaSpacing.space4, bottom = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        items(folders, key = { it.id }) { folder ->
            FolderChip(
                name = folder.name,
                count = folder.noteCount,
                colour = folder.colour,
                icon = Res.drawable.ic_folder,
                onClick = { onOpenPlace(NotesPlace.Folder(folder.id)) },
                modifier = Modifier.testTag("notes-folder-${folder.id}"),
            )
        }
        item(key = "no-folder") {
            FolderChip(
                name = stringResource(Res.string.notes_filing_no_folder),
                count = null,
                colour = null,
                icon = Res.drawable.ic_inbox,
                onClick = { onOpenPlace(NotesPlace.NoFolder) },
                modifier = Modifier.testTag("notes-no-folder"),
            )
        }
        item(key = "archive") {
            FolderChip(
                name = stringResource(Res.string.notes_filing_archive),
                count = null,
                colour = null,
                icon = Res.drawable.ic_archive,
                onClick = { onOpenPlace(NotesPlace.Archive) },
                modifier = Modifier.testTag("notes-archive"),
            )
        }
        item(key = "new-folder") {
            FolderChip(
                name = stringResource(Res.string.notes_folders_new),
                count = null,
                colour = null,
                icon = Res.drawable.ic_folder_plus,
                onClick = onNewFolder,
                modifier = Modifier.testTag("notes-new-folder").offlineDisabled(offline),
            )
        }
    }
}

@Composable
private fun NoMatches() {
    Text(
        text = stringResource(Res.string.notes_list_no_matches),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("notes-no-matches"),
    )
}

/**
 * Design 11.5: no notes yet, with New note in the middle for a member with edit and no button for one who
 * may only view. The folder strip stays above it, as the web's folder tabs do, so the Archive and New folder
 * stay in reach when every note is archived.
 */
@Composable
private fun NoNotes(
    folders: List<NoteFolder>,
    canEdit: Boolean,
    offline: Boolean,
    onNewNote: () -> Unit,
    onOpenPlace: (NotesPlace) -> Unit,
    onNewFolder: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        NotesSectionTitle(Res.string.notes_folders_label)
        FolderStrip(folders = folders, offline = offline, onOpenPlace = onOpenPlace, onNewFolder = onNewFolder)
        EmptyState(
            icon = Res.drawable.ic_notebook_pen,
            title = stringResource(Res.string.notes_list_empty_title),
            text = stringResource(if (canEdit) Res.string.notes_list_empty else Res.string.notes_list_empty_view_only),
            modifier = Modifier.fillMaxWidth().testTag("notes-empty"),
            action =
                if (canEdit) {
                    {
                        Button(
                            text = stringResource(Res.string.notes_list_new_note),
                            onClick = onNewNote,
                            leadingIcon = Res.drawable.ic_plus,
                            modifier = Modifier.testTag("notes-empty-new-note").offlineDisabled(offline),
                        )
                    }
                } else {
                    null
                },
        )
    }
}
