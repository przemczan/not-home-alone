package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import com.nothomealone.links.StoredLink
import com.nothomealone.madethrough.addedThroughText
import com.nothomealone.members.Member
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.components.NoteColours
import com.nothomealone.notes.ui.components.folderFormPanel
import com.nothomealone.notes.ui.history.NoteHistoryViewModel
import com.nothomealone.notes.ui.history.noteHistoryPanel
import com.nothomealone.notes.ui.history.noteHistoryViewModel
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_archive_restore
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_folder_x
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.notes_actions_copy_link
import com.nothomealone.resources.notes_actions_link_copied
import com.nothomealone.resources.notes_colour_label
import com.nothomealone.resources.notes_delete_action
import com.nothomealone.resources.notes_delete_title
import com.nothomealone.resources.notes_filing_archive
import com.nothomealone.resources.notes_filing_folder
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_filing_pin
import com.nothomealone.resources.notes_filing_unpin
import com.nothomealone.resources.notes_folders_count
import com.nothomealone.resources.notes_folders_new
import com.nothomealone.resources.notes_history_title
import com.nothomealone.resources.notes_mobile_archive_bring_back
import com.nothomealone.resources.notes_mobile_note_colour_hint
import com.nothomealone.resources.notes_mobile_note_delete_private
import com.nothomealone.resources.notes_mobile_note_delete_shared
import com.nothomealone.resources.notes_mobile_note_everyone
import com.nothomealone.resources.notes_mobile_note_folders_private
import com.nothomealone.resources.notes_mobile_note_move_to
import com.nothomealone.resources.notes_mobile_note_only_you
import com.nothomealone.resources.notes_mobile_note_save_colour
import com.nothomealone.resources.notes_share_label
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.memberColor
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/** A note's panels: its options and what they lead to. */
internal enum class NotePanel { Options, Colour, Folder, NewFolder, History, Delete }

/** Which note's panel is open, and which; a screen has one for the note it shows or for the row held. */
@Stable
internal class NotePanels {
    /** The note as its options opened. */
    var note: NoteDetails? by mutableStateOf(null)
        private set
    var open: NotePanel? by mutableStateOf(null)
        private set

    fun openOptions(note: NoteDetails) {
        this.note = note
        open = NotePanel.Options
    }

    fun show(panel: NotePanel) {
        open = panel
    }

    fun close() {
        open = null
    }
}

/** What a note's options need of the screen they open on. */
internal class NoteOptions(
    val folders: List<NoteFolder>,
    /** Whom an assistant that made a note acted as; none until they load. */
    val members: List<Member>,
    val permissions: NotesPermissions,
    val changes: NoteChanges,
    val guard: OfflineGuard,
    val noteLink: (NoteDetails) -> String,
    val snackbar: SnackbarHostState,
    val navigator: ShellNavigator,
    val itemActionRouter: ItemActionRouter,
    /** Opens a version picked in the note's history. */
    val onOpenVersion: (NoteDetails, versionId: String) -> Unit,
    /** After the member confirmed; the open note leaves its screen once it is deleted. */
    val onDelete: (NoteDetails) -> Unit,
    /** The open note leaves its screen once it is archived. */
    val onArchive: (NoteDetails) -> Unit = { changes.setArchived(it, archived = true) },
    /** Called only while the history is open; tests give their own, without Koin. */
    val historyOf: @Composable (noteId: String) -> NoteHistoryViewModel = { noteHistoryViewModel(it) },
)

/**
 * The panel open for a note through [panels], or null: its options, its colour, its folder with a new one, its history,
 * or the question before deleting it. [current] is the note as it is now, for one that changed since its options opened.
 * An archived note can only be brought back or deleted. Always call it: it draws the sheets other modules' actions open.
 */
@Composable
internal fun notePanel(
    panels: NotePanels,
    current: NoteDetails?,
    options: NoteOptions,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
): DockPanel? {
    val note = current?.takeIf { it.id == panels.note?.id } ?: panels.note ?: return null
    val title = note.title.ifBlank { stringResource(Res.string.notes_untitled) }
    val itemActions =
        rememberItemActions(
            item = ActionItem(StoredLink(ModuleKeys.NOTES, note.id), title),
            private = !note.shared,
            navigator = options.navigator,
            snackbar = options.snackbar,
            router = options.itemActionRouter,
            // A private note opens only in Notes, so its link never does.
            linkable = note.shared,
        )
    itemActions.OpenSheet()
    val back = { panels.show(NotePanel.Options) }
    return when (panels.open) {
        null -> {
            null
        }

        NotePanel.Options -> {
            optionsPanel(note, title, panels, options, itemActions)
        }

        NotePanel.Colour -> {
            colourPanel(note, panels, options, onClose = back)
        }

        NotePanel.Folder -> {
            folderPanel(note, panels, options, onClose = back)
        }

        NotePanel.NewFolder -> {
            newFolderPanel(note, panels, options)
        }

        NotePanel.History -> {
            noteHistoryPanel(
                viewModel = options.historyOf(note.id),
                timeZone = timeZone,
                clock = clock,
                onOpen = { versionId -> options.onOpenVersion(note, versionId) },
                onClose = back,
                onLeave = panels::close,
            )
        }

        NotePanel.Delete -> {
            deletePanel(note, title, panels, options, onClose = back)
        }
    }
}

@Composable
private fun optionsPanel(
    note: NoteDetails,
    title: String,
    panels: NotePanels,
    options: NoteOptions,
    itemActions: ItemActions,
): DockPanel {
    val copyLink = rememberCopyLink(note, options)
    val bringBack: (@Composable () -> Unit)? =
        if (note.archived) {
            {
                val dock = LocalDockState.current
                BringBackRow(onClick = { options.guard.guard { dock.closeThen { options.changes.setArchived(note, archived = false) } } })
            }
        } else {
            null
        }
    return DockPanel(key = "note-options", title = title, onClose = panels::close, row = bringBack) {
        val dock = LocalDockState.current

        // Guarded as it is tapped, so an option that needs the server leaves the panel open while offline.
        fun change(act: () -> Unit) = options.guard.guard { dock.closeThen(act) }
        // Said here as it stays for good, while the note's status line moves on to who changed it since.
        PanelTitle(title, supporting = addedThroughText(note.madeThrough.added, options.members))
        if (!note.archived) {
            OptionTiles(noteTiles(note, panels, options, dock, ::change))
            if (options.permissions.canShare(note)) ShareRow(note, options)
            itemActions.menuItems.forEach { item ->
                OptionRow(
                    text = stringResource(item.label),
                    icon = item.icon,
                    onClick = closeThen(item.onSelect),
                    supporting = item.supportingText?.let { stringResource(it) },
                    enabled = item.enabled,
                    modifier = Modifier.testTag("note-item-action"),
                )
            }
            OptionRow(
                text = stringResource(Res.string.notes_actions_copy_link),
                icon = Res.drawable.ic_link,
                onClick = closeThen(copyLink),
                modifier = Modifier.testTag("note-copy-link"),
            )
            OptionRow(
                text = stringResource(Res.string.notes_filing_archive),
                icon = Res.drawable.ic_archive,
                onClick = { change { options.onArchive(note) } },
                modifier = Modifier.testTag("note-archive"),
            )
        }
        if (options.permissions.canDelete(note)) {
            OptionRow(
                text = stringResource(Res.string.notes_delete_action),
                icon = Res.drawable.ic_trash_2,
                onClick = { change { panels.show(NotePanel.Delete) } },
                destructive = true,
                modifier = Modifier.testTag("note-delete"),
            )
        }
    }
}

/** The most used: pinning, filing, the colour where the member may change it, and the versions. */
@Composable
private fun noteTiles(
    note: NoteDetails,
    panels: NotePanels,
    options: NoteOptions,
    dock: DockState,
    change: (() -> Unit) -> Unit,
): List<OptionTile> =
    listOfNotNull(
        OptionTile(
            label = stringResource(if (note.pinned) Res.string.notes_filing_unpin else Res.string.notes_filing_pin),
            icon = if (note.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
        ) { change { options.changes.setPinned(note, !note.pinned) } },
        OptionTile(label = stringResource(Res.string.notes_filing_folder), icon = Res.drawable.ic_folder) {
            change { panels.show(NotePanel.Folder) }
        },
        if (options.permissions.canRecolour) {
            OptionTile(label = stringResource(Res.string.notes_colour_label), icon = Res.drawable.ic_palette) {
                change { panels.show(NotePanel.Colour) }
            }
        } else {
            null
        },
        OptionTile(label = stringResource(Res.string.notes_history_title), icon = Res.drawable.ic_history) {
            dock.closeThen { panels.show(NotePanel.History) }
        },
    )

/** The wide button of an archived note, open or held in the archive. */
@Composable
internal fun BringBackRow(
    onClick: () -> Unit,
    onOptions: (() -> Unit)? = null,
) = DockButtonRow(
    text = stringResource(Res.string.notes_mobile_archive_bring_back),
    icon = Res.drawable.ic_archive_restore,
    onClick = onClick,
    onOptions = onOptions,
    modifier = Modifier.testTag("note-bring-back"),
)

/** The switch shows the change at once; the note's own update follows over the live stream. */
@Composable
private fun ShareRow(
    note: NoteDetails,
    options: NoteOptions,
) {
    var shared by remember(note.id, note.shared) { mutableStateOf(note.shared) }
    OptionSwitchRow(
        text = stringResource(Res.string.notes_share_label),
        icon = Res.drawable.ic_users,
        checked = shared,
        onCheckedChange = { on ->
            options.guard.guard {
                shared = on
                options.changes.setShared(note, on, onFailed = { shared = !on })
            }
        },
        supporting = stringResource(if (shared) Res.string.notes_mobile_note_everyone else Res.string.notes_mobile_note_only_you),
        modifier = Modifier.testTag("note-share"),
    )
}

@Composable
private fun rememberCopyLink(
    note: NoteDetails,
    options: NoteOptions,
): () -> Unit {
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboard.current
    return {
        scope.launch {
            clipboard.setClipEntry(plainTextClipEntry(options.noteLink(note)))
            // Android 13 and later confirm a copy themselves.
            if (!systemConfirmsCopy) options.snackbar.show(getString(Res.string.notes_actions_link_copied))
        }
    }
}

@Composable
private fun colourPanel(
    note: NoteDetails,
    panels: NotePanels,
    options: NoteOptions,
    onClose: () -> Unit,
): DockPanel =
    colourPickPanel(
        initial = note.colour,
        onPicked = { colour ->
            options.guard.guard {
                panels.close()
                options.changes.recolour(note, colour)
            }
        },
        onClose = onClose,
    )

/** A note's colour to pick, starting from [initial]; the wide button gives what is picked to [onPicked]. */
@Composable
internal fun colourPickPanel(
    initial: NoteColour?,
    onPicked: (NoteColour?) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    var colour by remember { mutableStateOf(initial) }
    val title = stringResource(Res.string.notes_colour_label)
    return DockPanel(
        key = "note-colour",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.notes_mobile_note_save_colour),
                onClick = { onPicked(colour) },
                modifier = Modifier.testTag("note-colour-save"),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.notes_mobile_note_colour_hint))
        NoteColours(selected = colour, onSelect = { colour = it }, allowNone = true)
    }
}

@Composable
private fun folderPanel(
    note: NoteDetails,
    panels: NotePanels,
    options: NoteOptions,
    onClose: () -> Unit,
): DockPanel {
    val pick = rememberFolderPick(note.folderId)
    return folderPickPanel(
        folders = options.folders,
        pick = pick,
        act = stringResource(Res.string.notes_mobile_note_move_to),
        onPicked = { folder ->
            options.guard.guard {
                panels.close()
                options.changes.file(note, folder)
            }
        },
        onNewFolder = { panels.show(NotePanel.NewFolder) },
        onClose = onClose,
    )
}

/** The folder picked in a [folderPickPanel] and not saved yet: its id, null for no folder. */
@Stable
internal class FolderPick(
    folderId: String?,
) {
    var folderId: String? by mutableStateOf(folderId)
}

@Composable
internal fun rememberFolderPick(folderId: String?): FolderPick = remember { FolderPick(folderId) }

/** The member's [folders] to pick one for a note, or none; the wide button says what it does ([act]). */
@Composable
internal fun folderPickPanel(
    folders: List<NoteFolder>,
    pick: FolderPick,
    act: String,
    onPicked: (NoteFolder?) -> Unit,
    onNewFolder: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.notes_filing_folder)
    return DockPanel(
        key = "note-folder",
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = act,
                onClick = { onPicked(folders.firstOrNull { it.id == pick.folderId }) },
                modifier = Modifier.testTag("note-folder-save"),
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.notes_mobile_note_folders_private))
        PickRow(
            text = stringResource(Res.string.notes_filing_no_folder),
            picked = folders.none { it.id == pick.folderId },
            onPick = { pick.folderId = null },
            lead = { LeadTile(Res.drawable.ic_folder_x) },
        )
        folders.forEach { folder ->
            PickRow(
                text = folder.name,
                picked = folder.id == pick.folderId,
                onPick = { pick.folderId = folder.id },
                supporting = pluralStringResource(Res.plurals.notes_folders_count, folder.noteCount, folder.noteCount),
                lead = { LeadTile(Res.drawable.ic_folder, colour = memberColor(folder.colour.apiValue)) },
            )
        }
        OptionRow(
            text = stringResource(Res.string.notes_folders_new),
            icon = Res.drawable.ic_plus,
            onClick = onNewFolder,
            modifier = Modifier.testTag("note-new-folder"),
        )
    }
}

/** Makes a folder and files the note in it. */
@Composable
private fun newFolderPanel(
    note: NoteDetails,
    panels: NotePanels,
    options: NoteOptions,
): DockPanel =
    folderFormPanel(
        folder = null,
        offline = false,
        onSave = { name, colour ->
            options.guard.guard {
                panels.close()
                options.changes.makeFolder(name, colour, fileNote = note)
            }
        },
        onClose = { panels.show(NotePanel.Folder) },
    )

@Composable
private fun deletePanel(
    note: NoteDetails,
    title: String,
    panels: NotePanels,
    options: NoteOptions,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = "note-delete",
        title = stringResource(Res.string.notes_delete_title, title),
        text = stringResource(if (note.shared) Res.string.notes_mobile_note_delete_shared else Res.string.notes_mobile_note_delete_private),
        act = stringResource(Res.string.notes_delete_action),
        onAct = {
            options.guard.guard {
                panels.close()
                options.onDelete(note)
            }
        },
        onClose = onClose,
    )
