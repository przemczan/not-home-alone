package com.nothomealone.notes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoteHistoryRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.components.FolderFormSheet
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_inbox
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.notes_filing_archive
import com.nothomealone.resources.notes_filing_empty_archive
import com.nothomealone.resources.notes_filing_empty_archive_title
import com.nothomealone.resources.notes_filing_empty_folder
import com.nothomealone.resources.notes_filing_empty_folder_title
import com.nothomealone.resources.notes_filing_empty_no_folder
import com.nothomealone.resources.notes_filing_empty_no_folder_title
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_folders_cancel
import com.nothomealone.resources.notes_folders_change
import com.nothomealone.resources.notes_folders_change_title
import com.nothomealone.resources.notes_folders_count
import com.nothomealone.resources.notes_folders_delete
import com.nothomealone.resources.notes_folders_delete_body
import com.nothomealone.resources.notes_folders_delete_confirm
import com.nothomealone.resources.notes_folders_delete_title
import com.nothomealone.resources.notes_folders_save
import com.nothomealone.resources.notes_list_load_failed
import com.nothomealone.resources.notes_list_new_note
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.ScreenState
import com.nothomealone.states.offlineDisabled
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.ExtendedFab
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.OverflowMenu
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * Design 8.2, a folder, No folder or the Archive, pushed over Notes: [NotesPlaceContent] wired to
 * [viewModel]. A folder deleted, here or on another device, goes back to Notes.
 */
@Composable
fun NotesPlaceScreen(
    place: NotesPlace,
    navigator: ShellNavigator,
    viewModel: NotesListViewModel = koinViewModel(key = "notes-$place") { parametersOf(place) },
    clock: Clock = koinInject(),
    itemActionRouter: ItemActionRouter = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    // Deleting the folder here both calls back and makes it gone: going back twice would leave Notes too.
    var left by remember { mutableStateOf(false) }
    val leave = {
        if (!left) {
            left = true
            navigator.back()
        }
    }
    val folderGone = uiState.folderGone(place)
    LaunchedEffect(folderGone) { if (folderGone) leave() }
    NotesNotices(changes = viewModel.changes, snackbar = snackbar)
    NotesPlaceContent(
        place = place,
        uiState = uiState,
        changes = viewModel.changes,
        guard = guard,
        snackbar = snackbar,
        navigator = navigator,
        itemActionRouter = itemActionRouter,
        now = clock.now(),
        actions =
            NotesListActions(
                onRefresh = viewModel::refresh,
                onBack = leave,
                onOpenNote = { navigator.push(NoteRoute(it)) },
                onNewNote = { navigator.push(NewNoteRoute(folderId = (place as? NotesPlace.Folder)?.folderId)) },
                onHistory = { navigator.push(NoteHistoryRoute(it.id)) },
                noteLink = rememberNoteLink(),
            ),
    )
}

/**
 * The notes of [place] as drawn from [uiState] (design 8.2): its name and note count in the top bar, its
 * notes pinned first, each card opening its note and its long-press its actions (8.7). A folder's overflow
 * holds "Rename and colour" and "Delete the folder", which asks first, moves its notes to No folder and goes
 * back. New note, with edit, makes the note in the folder shown; the Archive has none. Offline, every change
 * goes through [guard]. Other modules' actions on a note come through [itemActionRouter] and use [navigator].
 */
@Composable
internal fun NotesPlaceContent(
    place: NotesPlace,
    uiState: NotesListUiState,
    changes: NoteChanges,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    navigator: ShellNavigator,
    itemActionRouter: ItemActionRouter,
    now: Instant,
    actions: NotesListActions,
    modifier: Modifier = Modifier,
) {
    val offline by guard.isOffline.collectAsState()
    val noteActions = rememberNoteActionsState()
    val folder = uiState.folderOf(place)
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            PlaceTopBar(place = place, uiState = uiState, folder = folder, changes = changes, guard = guard, onBack = actions.onBack)
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.notes,
                    errorTitle = stringResource(Res.string.notes_list_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { NotesSkeleton() },
                    isEmpty = { it.isEmpty() },
                    empty = { RefreshableLists(onRefresh = actions.onRefresh) { EmptyPlace(place = place, folder = folder) } },
                ) { notes ->
                    RefreshableLists(onRefresh = actions.onRefresh) {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(top = NhaSpacing.space3, bottom = NOTES_FAB_ROOM),
                        ) {
                            noteCards(
                                notes = notes,
                                members = uiState.members,
                                now = now,
                                onOpen = { actions.onOpenNote(it.id) },
                                onActions = noteActions::open,
                            )
                        }
                    }
                }
                if (uiState.permissions.canEdit && place != NotesPlace.Archive) {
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
            navigator = navigator,
            itemActionRouter = itemActionRouter,
            onDelete = { changes.delete(it) },
            onHistory = actions.onHistory,
        )
    }
}

/** The top bar: back, the place's name and count, and a folder's own actions, with their sheet and dialog. */
@Composable
private fun PlaceTopBar(
    place: NotesPlace,
    uiState: NotesListUiState,
    folder: NoteFolder?,
    changes: NoteChanges,
    guard: OfflineGuard,
    onBack: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val offline by guard.isOffline.collectAsState()
    val renameSheet = rememberBottomSheetState()
    var menuOpen by remember { mutableStateOf(false) }
    var confirmingDelete by remember { mutableStateOf(false) }
    val count = (uiState.notes as? LoadState.Content)?.data?.size ?: folder?.noteCount
    TopBar(
        title =
            when (place) {
                is NotesPlace.Folder -> folder?.name.orEmpty()
                NotesPlace.NoFolder -> stringResource(Res.string.notes_filing_no_folder)
                NotesPlace.Archive -> stringResource(Res.string.notes_filing_archive)
                NotesPlace.All -> ""
            },
        subtitle = count?.let { pluralStringResource(Res.plurals.notes_folders_count, it, it) },
        navigation = { TopBarBackButton(onClick = onBack) },
        actions = {
            if (folder != null) {
                OverflowMenu(expanded = menuOpen, onExpandedChange = { menuOpen = it }) {
                    MenuItem(
                        text = stringResource(Res.string.notes_folders_change),
                        icon = Res.drawable.ic_pencil,
                        onClick = {
                            menuOpen = false
                            guard.guard { scope.launch { renameSheet.show() } }
                        },
                        modifier = Modifier.testTag("folder-action-change").offlineDisabled(offline),
                    )
                    MenuItem(
                        text = stringResource(Res.string.notes_folders_delete),
                        icon = Res.drawable.ic_trash_2,
                        destructive = true,
                        onClick = {
                            menuOpen = false
                            guard.guard { confirmingDelete = true }
                        },
                        modifier = Modifier.testTag("folder-action-delete").offlineDisabled(offline),
                    )
                }
            }
        },
        modifier = Modifier.fillMaxWidth(),
    )
    if (folder != null) {
        FolderFormSheet(
            state = renameSheet,
            title = stringResource(Res.string.notes_folders_change_title),
            confirmLabel = stringResource(Res.string.notes_folders_save),
            initialName = folder.name,
            initialColour = folder.colour,
            guard = guard,
            onSave = { name, colour -> changes.changeFolder(folder, name, colour) },
        )
        Dialog(
            visible = confirmingDelete,
            title = stringResource(Res.string.notes_folders_delete_title, folder.name),
            text = stringResource(Res.string.notes_folders_delete_body),
            confirm =
                DialogAction(stringResource(Res.string.notes_folders_delete_confirm)) {
                    confirmingDelete = false
                    guard.guard { changes.deleteFolder(folder) { onBack() } }
                },
            dismiss = DialogAction(stringResource(Res.string.notes_folders_cancel)) { confirmingDelete = false },
            destructive = true,
        )
    }
}

/** The place with no notes: what fills it, in the web's words for a folder, No folder and the Archive. */
@Composable
private fun EmptyPlace(
    place: NotesPlace,
    folder: NoteFolder?,
) {
    val (icon, title, text) =
        when (place) {
            NotesPlace.Archive -> {
                Triple(
                    Res.drawable.ic_archive,
                    stringResource(Res.string.notes_filing_empty_archive_title),
                    stringResource(Res.string.notes_filing_empty_archive),
                )
            }

            NotesPlace.NoFolder -> {
                Triple(
                    Res.drawable.ic_inbox,
                    stringResource(Res.string.notes_filing_empty_no_folder_title),
                    stringResource(Res.string.notes_filing_empty_no_folder),
                )
            }

            else -> {
                Triple(
                    Res.drawable.ic_folder,
                    stringResource(Res.string.notes_filing_empty_folder_title, folder?.name.orEmpty()),
                    stringResource(Res.string.notes_filing_empty_folder),
                )
            }
        }
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(icon = icon, title = title, text = text, modifier = Modifier.fillMaxWidth().testTag("notes-empty"))
    }
}
