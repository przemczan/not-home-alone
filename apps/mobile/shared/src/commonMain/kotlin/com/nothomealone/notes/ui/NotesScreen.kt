package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoFolderRoute
import com.nothomealone.notes.NoteFolderRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.NoteVersionRoute
import com.nothomealone.notes.NotesArchiveRoute
import com.nothomealone.notes.NotesRoute
import com.nothomealone.notes.data.NoteSummary
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.components.folderFormPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_folder_plus
import com.nothomealone.resources.ic_folder_x
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_folders_count
import com.nothomealone.resources.notes_folders_new
import com.nothomealone.resources.notes_list_empty_title
import com.nothomealone.resources.notes_list_empty_view_only
import com.nothomealone.resources.notes_list_new_checklist
import com.nothomealone.resources.notes_list_new_note
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_list_title
import com.nothomealone.resources.notes_mobile_list_archived
import com.nothomealone.resources.notes_mobile_list_current
import com.nothomealone.resources.notes_mobile_list_find
import com.nothomealone.resources.notes_mobile_list_find_or_add
import com.nothomealone.resources.notes_mobile_list_first_text
import com.nothomealone.resources.notes_mobile_list_first_title
import com.nothomealone.resources.notes_mobile_list_getting
import com.nothomealone.resources.notes_mobile_list_name_first
import com.nothomealone.resources.notes_mobile_list_own_notes
import com.nothomealone.resources.notes_mobile_list_status
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ROWS_WITHOUT_COUNTS
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SegmentedControl
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/** Notes: [NotesContent] wired to [viewModel], with what its rows, folders and dock open. */
@Composable
fun NotesScreen(
    navigator: ShellNavigator,
    viewModel: NotesListViewModel = koinViewModel(key = "notes-all") { parametersOf(NotesPlace.All) },
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    NotesContent(
        uiState = uiState,
        options = noteOptionsOfList(viewModel, uiState, navigator),
        time = NotesClockTime(clock.now(), TimeZone.currentSystemDefault()),
        actions =
            NotesListActions(
                onRefresh = viewModel::refresh,
                onOpenNote = { navigator.push(NoteRoute(it)) },
                onOpenPlace = { navigator.push(routeOf(it)) },
                onNewNote = { title -> navigator.push(NewNoteRoute(title = title)) },
                onNewChecklist = { navigator.push(NewNoteRoute(checklist = true)) },
            ),
    )
}

/** What the options of a note held in a list need, its notices shown over the list with those it [accepts] from a screen that closed. */
@Composable
internal fun noteOptionsOfList(
    viewModel: NotesListViewModel,
    uiState: NotesListUiState,
    navigator: ShellNavigator,
    itemActionRouter: ItemActionRouter = koinInject(),
    carriedNotices: CarriedNotices = koinInject(),
    accepts: (NotesNotice) -> Boolean = { true },
): NoteOptions {
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    NotesNotices(viewModel.changes, snackbar, carriedNotices, accepts)
    return NoteOptions(
        folders = uiState.loadedFolders,
        members = uiState.members,
        permissions = uiState.permissions,
        changes = viewModel.changes,
        guard = guard,
        noteLink = rememberNoteLink(),
        snackbar = snackbar,
        navigator = navigator,
        itemActionRouter = itemActionRouter,
        onOpenVersion = { note, versionId -> navigator.push(NoteVersionRoute(note.id, versionId)) },
        onDelete = { viewModel.changes.delete(it) },
    )
}

private fun routeOf(place: NotesPlace): Any =
    when (place) {
        is NotesPlace.Folder -> NoteFolderRoute(place.folderId)
        NotesPlace.NoFolder -> NoFolderRoute
        NotesPlace.Archive -> NotesArchiveRoute
        NotesPlace.All -> NotesRoute
    }

/**
 * Every note not archived, as drawn from [uiState]: the member's folders as chips, the pinned notes, then the others. The
 * dock's field finds a note or starts one of that name, and its plus starts an empty one. The options lead to the archived
 * notes, those in no folder, a new checklist and a new folder. Holding a row opens the note's [options].
 */
@Composable
internal fun NotesContent(
    uiState: NotesListUiState,
    options: NoteOptions,
    time: NotesClockTime,
    actions: NotesListActions,
) {
    val offline by options.guard.isOffline.collectAsState()
    val panels = remember { NotesListPanels() }
    val find = rememberFindText()
    val mayAdd = uiState.permissions.canEdit
    val findText = stringResource(if (mayAdd) Res.string.notes_mobile_list_find_or_add else Res.string.notes_mobile_list_find)
    ScreenLayout(
        title = stringResource(Res.string.notes_list_title),
        status =
            loadedStatus(uiState.notes, offline, time.timeZone, Res.string.notes_mobile_list_getting) { notes ->
                ScreenStatus(notesStatus(notes))
            },
        dock = { dock ->
            MainScreenDock(
                state = dock,
                snackbar = options.snackbar,
                panel =
                    screenPanel {
                        notesListPanel(panels, find, uiState.notes, options, time, findText, actions, mayAdd = mayAdd && !offline) { open ->
                            when (open) {
                                NotesListPanel.Options -> optionsPanel(panels, options, actions)
                                NotesListPanel.FolderForm -> newFolderPanel(panels, options, offline)
                                NotesListPanel.DeleteFolder -> null
                            }
                        }
                    },
            ) {
                val none = uiState.loadedNotes?.isEmpty() == true
                NotesListDockRow(
                    notes = uiState.notes,
                    find = find,
                    placeholder = if (none && mayAdd) stringResource(Res.string.notes_mobile_list_name_first) else findText,
                    newNoteLabel = stringResource(Res.string.notes_list_new_note),
                    mayAdd = mayAdd,
                    offline = offline,
                    actions = actions,
                    onOptions = { panels.open = NotesListPanel.Options },
                )
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            val folders = uiState.loadedFolders
            val counted = uiState.loadedNotes.orEmpty().size > ROWS_WITHOUT_COUNTS
            val chips: (@Composable () -> Unit)? =
                if (folders.isEmpty()) {
                    null
                } else {
                    { FolderChips(folders, counted, onOpen = { actions.onOpenPlace(NotesPlace.Folder(it.id)) }) }
                }
            NotesBody(
                notes = uiState.notes,
                padding = padding,
                empty = {
                    MessageUnderChips(chips) {
                        ScreenMessage(
                            icon = Res.drawable.ic_notebook_pen,
                            title =
                                stringResource(
                                    if (mayAdd) Res.string.notes_mobile_list_first_title else Res.string.notes_list_empty_title,
                                ),
                            text =
                                stringResource(
                                    if (mayAdd) Res.string.notes_mobile_list_first_text else Res.string.notes_list_empty_view_only,
                                ),
                            padding = padding,
                        )
                    }
                },
            ) { notes ->
                NotesSections(
                    sections = allNotesSections(notes, time),
                    members = uiState.members,
                    time = time,
                    padding = padding,
                    onOpen = { actions.onOpenNote(it.id) },
                    onOptions = panels.note::openOptions,
                    before = chips,
                )
            }
        }
    }
}

/** "5 notes · 2 only yours". */
@Composable
private fun notesStatus(notes: List<NoteSummary>): String {
    if (notes.isEmpty()) return stringResource(Res.string.notes_list_empty_title)
    val all = pluralStringResource(Res.plurals.notes_folders_count, notes.size, notes.size)
    val own = notes.count { !it.shared }
    if (own == 0) return all
    return stringResource(Res.string.notes_mobile_list_status, all, stringResource(Res.string.notes_mobile_list_own_notes, own.toString()))
}

@Composable
private fun optionsPanel(
    panels: NotesListPanels,
    options: NoteOptions,
    actions: NotesListActions,
): DockPanel {
    val title = stringResource(Res.string.notes_list_title)
    val current = stringResource(Res.string.notes_mobile_list_current)
    val archived = stringResource(Res.string.notes_mobile_list_archived)
    return DockPanel(key = "notes-options", title = title, onClose = panels::close) {
        val dock = LocalDockState.current
        PanelTitle(title)
        // The archived notes are a screen of their own, so here the current ones always show.
        SegmentedControl(
            options = listOf(current, archived),
            selected = current,
            onSelectedChange = { dock.closeThen { if (it == archived) actions.onOpenPlace(NotesPlace.Archive) } },
            optionLabel = { it },
            modifier = Modifier.testTag("notes-current-or-archived"),
        )
        OptionTiles(
            listOfNotNull(
                if (options.permissions.canEdit) {
                    OptionTile(stringResource(Res.string.notes_list_new_checklist), Res.drawable.ic_list_checks) {
                        options.guard.guard { dock.closeThen(actions.onNewChecklist) }
                    }
                } else {
                    null
                },
                OptionTile(stringResource(Res.string.notes_folders_new), Res.drawable.ic_folder_plus) {
                    options.guard.guard { dock.closeThen { panels.open = NotesListPanel.FolderForm } }
                },
                OptionTile(stringResource(Res.string.notes_filing_no_folder), Res.drawable.ic_folder_x) {
                    dock.closeThen { actions.onOpenPlace(NotesPlace.NoFolder) }
                },
            ),
        )
    }
}

@Composable
private fun newFolderPanel(
    panels: NotesListPanels,
    options: NoteOptions,
    offline: Boolean,
): DockPanel =
    folderFormPanel(
        folder = null,
        offline = offline,
        onSave = { name, colour ->
            panels.close()
            options.changes.makeFolder(name, colour)
        },
        onClose = { panels.open = NotesListPanel.Options },
    )
