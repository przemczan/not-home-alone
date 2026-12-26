package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPlace
import com.nothomealone.notes.ui.components.folderFormPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_folder_x
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.notes_filing_empty_archive
import com.nothomealone.resources.notes_filing_empty_archive_title
import com.nothomealone.resources.notes_filing_empty_folder
import com.nothomealone.resources.notes_filing_empty_folder_title
import com.nothomealone.resources.notes_filing_empty_no_folder
import com.nothomealone.resources.notes_filing_empty_no_folder_title
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_folders_change
import com.nothomealone.resources.notes_folders_count
import com.nothomealone.resources.notes_folders_delete
import com.nothomealone.resources.notes_mobile_archive_find
import com.nothomealone.resources.notes_mobile_archive_status
import com.nothomealone.resources.notes_mobile_archive_title
import com.nothomealone.resources.notes_mobile_folder_delete_text
import com.nothomealone.resources.notes_mobile_folder_delete_title
import com.nothomealone.resources.notes_mobile_folder_find_or_add
import com.nothomealone.resources.notes_mobile_folder_new_checklist
import com.nothomealone.resources.notes_mobile_folder_new_note
import com.nothomealone.resources.notes_mobile_folder_private
import com.nothomealone.resources.notes_mobile_folder_status
import com.nothomealone.resources.notes_mobile_list_find
import com.nothomealone.resources.notes_mobile_list_find_or_add
import com.nothomealone.resources.notes_mobile_list_getting
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.screenPanel
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/**
 * A folder, No folder or the archived notes, over Notes: [NotesPlaceContent] wired to [viewModel]. A folder deleted, here
 * or on another device, goes back to Notes.
 */
@Composable
fun NotesPlaceScreen(
    place: NotesPlace,
    navigator: ShellNavigator,
    viewModel: NotesListViewModel = koinViewModel(key = "notes-$place") { parametersOf(place) },
    clock: Clock = koinInject(),
    carriedNotices: CarriedNotices = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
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
    val folderId = (place as? NotesPlace.Folder)?.folderId
    NotesPlaceContent(
        place = place,
        uiState = uiState,
        options =
            noteOptionsOfList(
                viewModel,
                uiState,
                navigator,
                carriedNotices = carriedNotices,
                // Still drawn while it closes, it must leave its folder's to the list it goes back to.
                accepts = { it !is NotesNotice.FolderDeleted },
            ),
        time = NotesClockTime(clock.now(), TimeZone.currentSystemDefault()),
        actions =
            NotesListActions(
                onRefresh = viewModel::refresh,
                onBack = leave,
                onOpenNote = { navigator.push(NoteRoute(it)) },
                onNewNote = { title -> navigator.push(NewNoteRoute(folderId = folderId, title = title)) },
                onNewChecklist = { navigator.push(NewNoteRoute(folderId = folderId, checklist = true)) },
                onFolderDeleted = { notice ->
                    carriedNotices.carry(notice)
                    leave()
                },
            ),
    )
}

/**
 * The notes of [place] as drawn from [uiState]. The dock's field finds one of them, or starts one there; the archive's only
 * finds. A folder's options rename it, start a checklist in it and delete it. Holding a row opens the note's [options].
 */
@Composable
internal fun NotesPlaceContent(
    place: NotesPlace,
    uiState: NotesListUiState,
    options: NoteOptions,
    time: NotesClockTime,
    actions: NotesListActions,
) {
    val offline by options.guard.isOffline.collectAsState()
    val panels = remember { NotesListPanels() }
    val find = rememberFindText()
    val folder = uiState.folderOf(place)
    val mayAdd = uiState.permissions.canEdit && place != NotesPlace.Archive
    val findText = findText(place, folder, mayAdd)
    ScreenLayout(
        title = placeTitle(place, folder),
        status =
            loadedStatus(uiState.notes, offline, time.timeZone, Res.string.notes_mobile_list_getting) { notes ->
                ScreenStatus(placeStatus(place, notes.size))
            },
        onBack = actions.onBack,
        dock = { dock ->
            Dock(
                state = dock,
                snackbar = options.snackbar,
                panel =
                    screenPanel {
                        notesListPanel(panels, find, uiState.notes, options, time, findText, actions, mayAdd = mayAdd && !offline) { open ->
                            folder?.let { folderPanel(open, it, panels, options, offline, actions) }
                        }
                    },
            ) {
                NotesListDockRow(
                    notes = uiState.notes,
                    find = find,
                    placeholder = findText,
                    newNoteLabel = stringResource(Res.string.notes_mobile_folder_new_note),
                    mayAdd = mayAdd,
                    offline = offline,
                    actions = actions,
                    onOptions = if (folder == null) null else ({ panels.open = NotesListPanel.Options }),
                )
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            NotesBody(
                notes = uiState.notes,
                padding = padding,
                empty = {
                    val (icon, title, text) = emptyPlace(place, folder)
                    ScreenMessage(icon = icon, title = title, text = text, padding = padding)
                },
            ) { notes ->
                NotesSections(
                    sections = placeSections(notes, time),
                    members = uiState.members,
                    time = time,
                    padding = padding,
                    onOpen = { actions.onOpenNote(it.id) },
                    onOptions = panels.note::openOptions,
                )
            }
        }
    }
}

@Composable
private fun placeTitle(
    place: NotesPlace,
    folder: NoteFolder?,
): String =
    when (place) {
        NotesPlace.NoFolder -> stringResource(Res.string.notes_filing_no_folder)
        NotesPlace.Archive -> stringResource(Res.string.notes_mobile_archive_title)
        is NotesPlace.Folder, NotesPlace.All -> folder?.name.orEmpty()
    }

@Composable
private fun placeStatus(
    place: NotesPlace,
    count: Int,
): String =
    if (place == NotesPlace.Archive) {
        pluralStringResource(Res.plurals.notes_mobile_archive_status, count, count)
    } else {
        val notes = pluralStringResource(Res.plurals.notes_folders_count, count, count)
        if (place is NotesPlace.Folder) stringResource(Res.string.notes_mobile_folder_status, notes) else notes
    }

@Composable
private fun findText(
    place: NotesPlace,
    folder: NoteFolder?,
    mayAdd: Boolean,
): String =
    when {
        place == NotesPlace.Archive -> stringResource(Res.string.notes_mobile_archive_find)
        !mayAdd -> stringResource(Res.string.notes_mobile_list_find)
        folder != null -> stringResource(Res.string.notes_mobile_folder_find_or_add, folder.name)
        else -> stringResource(Res.string.notes_mobile_list_find_or_add)
    }

@Composable
private fun emptyPlace(
    place: NotesPlace,
    folder: NoteFolder?,
) = when (place) {
    NotesPlace.Archive -> {
        Triple(
            Res.drawable.ic_archive,
            stringResource(Res.string.notes_filing_empty_archive_title),
            stringResource(Res.string.notes_filing_empty_archive),
        )
    }

    NotesPlace.NoFolder -> {
        Triple(
            Res.drawable.ic_folder_x,
            stringResource(Res.string.notes_filing_empty_no_folder_title),
            stringResource(Res.string.notes_filing_empty_no_folder),
        )
    }

    is NotesPlace.Folder, NotesPlace.All -> {
        Triple(
            Res.drawable.ic_folder,
            stringResource(Res.string.notes_filing_empty_folder_title, folder?.name.orEmpty()),
            stringResource(Res.string.notes_filing_empty_folder),
        )
    }
}

@Composable
private fun folderPanel(
    open: NotesListPanel,
    folder: NoteFolder,
    panels: NotesListPanels,
    options: NoteOptions,
    offline: Boolean,
    actions: NotesListActions,
): DockPanel {
    val back = { panels.open = NotesListPanel.Options }
    return when (open) {
        NotesListPanel.Options -> {
            folderOptionsPanel(folder, panels, options, actions)
        }

        NotesListPanel.FolderForm -> {
            folderFormPanel(
                folder = folder,
                offline = offline,
                onSave = { name, colour ->
                    panels.close()
                    options.changes.changeFolder(folder, name, colour)
                },
                onClose = back,
            )
        }

        NotesListPanel.DeleteFolder -> {
            questionPanel(
                key = "folder-delete",
                title = stringResource(Res.string.notes_mobile_folder_delete_title, folder.name),
                text = stringResource(Res.string.notes_mobile_folder_delete_text),
                act = stringResource(Res.string.notes_folders_delete),
                onAct = {
                    options.guard.guard {
                        panels.close()
                        options.changes.deleteFolder(folder) { actions.onFolderDeleted(it) }
                    }
                },
                onClose = back,
            )
        }
    }
}

@Composable
private fun folderOptionsPanel(
    folder: NoteFolder,
    panels: NotesListPanels,
    options: NoteOptions,
    actions: NotesListActions,
): DockPanel =
    DockPanel(key = "folder-options", title = folder.name, onClose = panels::close) {
        val dock = LocalDockState.current
        PanelTitle(folder.name, supporting = stringResource(Res.string.notes_mobile_folder_private))
        OptionRow(
            text = stringResource(Res.string.notes_folders_change),
            icon = Res.drawable.ic_pencil,
            onClick = { options.guard.guard { dock.closeThen { panels.open = NotesListPanel.FolderForm } } },
            modifier = Modifier.testTag("folder-change"),
        )
        if (options.permissions.canEdit) {
            OptionRow(
                text = stringResource(Res.string.notes_mobile_folder_new_checklist),
                icon = Res.drawable.ic_list_checks,
                onClick = {
                    options.guard.guard { dock.closeThen(actions.onNewChecklist) }
                },
                modifier = Modifier.testTag("folder-new-checklist"),
            )
        }
        OptionRow(
            text = stringResource(Res.string.notes_folders_delete),
            icon = Res.drawable.ic_trash_2,
            onClick = { options.guard.guard { dock.closeThen { panels.open = NotesListPanel.DeleteFolder } } },
            destructive = true,
            modifier = Modifier.testTag("folder-delete"),
        )
    }
