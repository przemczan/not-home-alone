package com.nothomealone.notes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.links.StoredLink
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.data.NotesPermissions
import com.nothomealone.notes.ui.components.ColourSwatchPicker
import com.nothomealone.notes.ui.components.FolderFormSheet
import com.nothomealone.notes.ui.components.MoveToFolderSheet
import com.nothomealone.notes.ui.components.NEW_FOLDER_COLOUR
import com.nothomealone.platform.plainTextClipEntry
import com.nothomealone.platform.systemConfirmsCopy
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_archive
import com.nothomealone.resources.ic_archive_restore
import com.nothomealone.resources.ic_copy
import com.nothomealone.resources.ic_folder_input
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.notes_actions_copy_link
import com.nothomealone.resources.notes_actions_link_copied
import com.nothomealone.resources.notes_checklist_add
import com.nothomealone.resources.notes_colour_change
import com.nothomealone.resources.notes_colour_hint
import com.nothomealone.resources.notes_colour_none
import com.nothomealone.resources.notes_colour_save
import com.nothomealone.resources.notes_colour_title
import com.nothomealone.resources.notes_delete_action
import com.nothomealone.resources.notes_delete_body
import com.nothomealone.resources.notes_delete_cancel
import com.nothomealone.resources.notes_delete_confirm
import com.nothomealone.resources.notes_delete_title
import com.nothomealone.resources.notes_filing_archive
import com.nothomealone.resources.notes_filing_move_to
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_filing_pin
import com.nothomealone.resources.notes_filing_unarchive
import com.nothomealone.resources.notes_filing_unpin
import com.nothomealone.resources.notes_folders_make
import com.nothomealone.resources.notes_folders_new_title
import com.nothomealone.resources.notes_history_open
import com.nothomealone.resources.notes_share_label
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.ItemActions
import com.nothomealone.shell.itemactions.rememberItemActions
import com.nothomealone.shell.memberColor
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource

/**
 * Which note's actions are open (design 8.7) and the sheets and the dialog they lead to. Made with
 * [rememberNoteActionsState]; a card's long-press, or the open note's overflow, calls [open].
 */
@Stable
internal class NoteActionsState(
    private val scope: CoroutineScope,
    val actionsSheet: BottomSheetState,
    val moveSheet: BottomSheetState,
    val newFolderSheet: BottomSheetState,
    val colourSheet: BottomSheetState,
) {
    /** The note whose actions show, as it was when opened; kept after the sheet closes for the sheets it leads to. */
    var note: NoteDetails? by mutableStateOf(null)
        private set

    /** The "Delete <title>?" dialog is up. */
    var confirmingDelete: Boolean by mutableStateOf(false)

    fun open(note: NoteDetails) {
        this.note = note
        scope.launch { actionsSheet.show() }
    }

    fun closeThen(action: () -> Unit) {
        action()
        scope.launch { actionsSheet.hide() }
    }

    /** Hides the actions sheet, then calls [action], such as opening another module's sheet: one sheet at a time. */
    fun hideThen(action: () -> Unit) {
        scope.launch {
            actionsSheet.hide()
            action()
        }
    }

    /** Hides [from], then opens [to]: one sheet at a time (docs/mobile-app/decisions/0015). */
    fun switchTo(
        from: BottomSheetState,
        to: BottomSheetState,
    ) {
        scope.launch {
            from.hide()
            to.show()
        }
    }
}

@Composable
internal fun rememberNoteActionsState(): NoteActionsState {
    val scope = rememberCoroutineScope()
    val actionsSheet = rememberBottomSheetState()
    val moveSheet = rememberBottomSheetState()
    val newFolderSheet = rememberBottomSheetState()
    val colourSheet = rememberBottomSheetState()
    return remember(scope, actionsSheet, moveSheet, newFolderSheet, colourSheet) {
        NoteActionsState(scope, actionsSheet, moveSheet, newFolderSheet, colourSheet)
    }
}

/**
 * A note's actions in a bottom sheet (design 8.7), for the note [NoteActionsState.open] named: Pin or Unpin
 * (not for an archived note), Move to folder with the folder it is in, Colour (with [NotesPermissions.canRecolour]),
 * the "Share with the family" switch (its owner only), Add checklist (when [onAddChecklist] is given, for an open
 * note with no items), History (when [onHistory] is given), Archive or
 * Unarchive, Copy link, which copies [noteLink] of the note, the actions other modules offer on a shared note
 * through [itemActionRouter] (such as Send to chat), and Delete the note (with
 * [NotesPermissions.canDelete]), which asks first and then calls [onDelete]; the caller deletes it with
 * [NoteChanges.delete], as the open note leaves its screen after. Move to folder opens its own sheet, whose
 * New folder makes a folder and files the note in it; Colour opens the colours and No colour; another module's
 * action opens its sheet, whose snackbars show on [snackbar]. Every change is made through [changes], and while
 * offline [guard] shows its snackbar instead. Rows are tagged `note-action-pin`, `-move`, `-colour`, `-share`,
 * `-add-checklist`, `-history`, `-archive`, `-copy-link`, `-item-action` and `-delete`.
 */
@Composable
internal fun NoteActionsSheet(
    state: NoteActionsState,
    folders: List<NoteFolder>,
    permissions: NotesPermissions,
    changes: NoteChanges,
    guard: OfflineGuard,
    noteLink: (NoteDetails) -> String,
    snackbar: SnackbarHostState,
    navigator: ShellNavigator,
    itemActionRouter: ItemActionRouter,
    onDelete: (NoteDetails) -> Unit,
    onHistory: ((NoteDetails) -> Unit)?,
    onAddChecklist: (() -> Unit)? = null,
) {
    val note = state.note
    val offline by guard.isOffline.collectAsState()
    val title = note?.title?.ifBlank { null } ?: stringResource(Res.string.notes_untitled)
    val itemActions =
        note?.let {
            rememberItemActions(
                item = ActionItem(StoredLink(ModuleKeys.NOTES, it.id), title),
                private = !it.shared,
                navigator = navigator,
                snackbar = snackbar,
                router = itemActionRouter,
            )
        }
    BottomSheet(
        state = state.actionsSheet,
        onDismiss = {},
        title = title,
    ) {
        if (note != null) {
            NoteActionRows(
                state = state,
                note = note,
                folders = folders,
                permissions = permissions,
                changes = changes,
                guard = guard,
                offline = offline,
                noteLink = noteLink,
                snackbar = snackbar,
                itemActions = itemActions,
                onHistory = onHistory,
                onAddChecklist = onAddChecklist,
            )
        }
    }
    itemActions?.OpenSheet()
    MoveToFolderSheet(
        state = state.moveSheet,
        folders = folders,
        currentFolderId = note?.folderId,
        guard = guard,
        onMove = { folder -> note?.let { changes.file(it, folder) } },
        onNewFolder = { state.switchTo(state.moveSheet, state.newFolderSheet) },
    )
    FolderFormSheet(
        state = state.newFolderSheet,
        title = stringResource(Res.string.notes_folders_new_title),
        confirmLabel = stringResource(Res.string.notes_folders_make),
        initialName = "",
        initialColour = NEW_FOLDER_COLOUR,
        guard = guard,
        onSave = { name, colour -> changes.makeFolder(name, colour, note) },
    )
    NoteColourSheet(
        state = state.colourSheet,
        note = note,
        guard = guard,
        onSave = { colour -> note?.let { changes.recolour(it, colour) } },
    )
    Dialog(
        visible = state.confirmingDelete,
        title = stringResource(Res.string.notes_delete_title, title),
        text = stringResource(Res.string.notes_delete_body),
        confirm =
            DialogAction(stringResource(Res.string.notes_delete_confirm)) {
                state.confirmingDelete = false
                note?.let { deleted -> guard.guard { onDelete(deleted) } }
            },
        dismiss = DialogAction(stringResource(Res.string.notes_delete_cancel)) { state.confirmingDelete = false },
        destructive = true,
    )
}

@Composable
private fun NoteActionRows(
    state: NoteActionsState,
    note: NoteDetails,
    folders: List<NoteFolder>,
    permissions: NotesPermissions,
    changes: NoteChanges,
    guard: OfflineGuard,
    offline: Boolean,
    noteLink: (NoteDetails) -> String,
    snackbar: SnackbarHostState,
    itemActions: ItemActions?,
    onHistory: ((NoteDetails) -> Unit)?,
    onAddChecklist: (() -> Unit)?,
) {
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboard.current
    val colors = NhaTheme.colors
    Column(modifier = Modifier.fillMaxWidth()) {
        if (!note.archived) {
            NoteActionRow(
                icon = if (note.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                title = stringResource(if (note.pinned) Res.string.notes_filing_unpin else Res.string.notes_filing_pin),
                tag = "note-action-pin",
                offline = offline,
                onClick = { guard.guard { state.closeThen { changes.setPinned(note, !note.pinned) } } },
            )
        }
        val folderName = folders.firstOrNull { it.id == note.folderId }?.name ?: stringResource(Res.string.notes_filing_no_folder)
        NoteActionRow(
            icon = Res.drawable.ic_folder_input,
            title = stringResource(Res.string.notes_filing_move_to),
            tag = "note-action-move",
            offline = offline,
            trailing = { TrailingText(folderName) },
            onClick = { guard.guard { state.switchTo(state.actionsSheet, state.moveSheet) } },
        )
        if (permissions.canRecolour) {
            NoteActionRow(
                icon = Res.drawable.ic_palette,
                title = stringResource(Res.string.notes_colour_change),
                tag = "note-action-colour",
                offline = offline,
                trailing = { ColourMark(note.colour) },
                onClick = { guard.guard { state.switchTo(state.actionsSheet, state.colourSheet) } },
            )
        }
        if (permissions.canShare(note)) {
            ShareRow(note = note, offline = offline, guard = guard, changes = changes)
        }
        if (onAddChecklist != null) {
            NoteActionRow(
                icon = Res.drawable.ic_list_checks,
                title = stringResource(Res.string.notes_checklist_add),
                tag = "note-action-add-checklist",
                offline = offline,
                onClick = { guard.guard { state.closeThen(onAddChecklist) } },
            )
        }
        if (onHistory != null) {
            NoteActionRow(
                icon = Res.drawable.ic_history,
                title = stringResource(Res.string.notes_history_open),
                tag = "note-action-history",
                offline = false,
                onClick = { state.closeThen { onHistory(note) } },
            )
        }
        NoteActionRow(
            icon = if (note.archived) Res.drawable.ic_archive_restore else Res.drawable.ic_archive,
            title = stringResource(if (note.archived) Res.string.notes_filing_unarchive else Res.string.notes_filing_archive),
            tag = "note-action-archive",
            offline = offline,
            onClick = { guard.guard { state.closeThen { changes.setArchived(note, !note.archived) } } },
        )
        NoteActionRow(
            icon = Res.drawable.ic_copy,
            title = stringResource(Res.string.notes_actions_copy_link),
            tag = "note-action-copy-link",
            offline = false,
            onClick = {
                val link = noteLink(note)
                state.closeThen {
                    scope.launch {
                        clipboard.setClipEntry(plainTextClipEntry(link))
                        // Android 13 and later confirm a copy themselves.
                        if (!systemConfirmsCopy) snackbar.show(getString(Res.string.notes_actions_link_copied))
                    }
                }
            },
        )
        itemActions?.menuItems?.forEach { item ->
            NoteActionRow(
                icon = item.icon,
                title = stringResource(item.label),
                tag = "note-action-item-action",
                offline = offline || !item.enabled,
                onClick = { guard.guard { state.hideThen(item.onSelect) } },
            )
        }
        if (permissions.canDelete(note)) {
            NoteActionRow(
                icon = Res.drawable.ic_trash_2,
                title = stringResource(Res.string.notes_delete_action),
                tag = "note-action-delete",
                offline = offline,
                tone = colors.destructiveText,
                onClick = { guard.guard { state.closeThen { state.confirmingDelete = true } } },
            )
        }
    }
}

/**
 * "Share with the family": its switch shows the change at once, as the note given may be the one opened
 * before; the note's own update follows over the live stream.
 */
@Composable
private fun ShareRow(
    note: NoteDetails,
    offline: Boolean,
    guard: OfflineGuard,
    changes: NoteChanges,
) {
    var shared by remember(note.id, note.shared) { mutableStateOf(note.shared) }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .padding(horizontal = NhaSpacing.space5)
                .offlineDisabled(offline),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon = Res.drawable.ic_users, contentDescription = null, tint = NhaTheme.colors.mutedForeground)
        Switch(
            checked = shared,
            onCheckedChange = { on ->
                guard.guard {
                    shared = on
                    changes.setShared(note, on)
                }
            },
            label = stringResource(Res.string.notes_share_label),
            modifier = Modifier.weight(1f).testTag("note-action-share"),
        )
    }
}

/**
 * A row of the note's actions (`.sheet .row`): the icon, the title and an optional [trailing] value at
 * the end, padded as the sheet's title is; a [tone], such as the danger text colour, colours the icon and
 * the title. While [offline] a row that changes something shows disabled, still tappable so the offline
 * guard can say why.
 */
@Composable
private fun NoteActionRow(
    icon: DrawableResource,
    title: String,
    tag: String,
    offline: Boolean,
    tone: Color? = null,
    trailing: (@Composable () -> Unit)? = null,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentAlignment = Alignment.CenterStart,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space14)
                .testTag(tag)
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else Color.Transparent)
                .offlineDisabled(offline),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = icon, contentDescription = null, tint = tone ?: colors.mutedForeground)
            Text(
                text = title,
                style = NhaTheme.typography.body,
                color = tone ?: colors.foreground,
                modifier = Modifier.weight(1f),
            )
            trailing?.invoke()
        }
    }
}

@Composable
private fun TrailingText(text: String) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.mutedForeground,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

/** `.notes-sw`: the note's colour as a 16 dp dot, or "No colour" in words. */
@Composable
private fun ColourMark(colour: NoteColour?) {
    if (colour == null) {
        TrailingText(stringResource(Res.string.notes_colour_none))
    } else {
        Box(modifier = Modifier.size(NhaSpacing.space4).background(memberColor(colour.apiValue).color, CircleShape))
    }
}

/**
 * The note's colour: "Everyone who sees the note sees its colour.", No colour and the eight colours, and
 * Save, which calls [onSave] (guarded while offline) and closes the sheet. Each opening starts from the
 * note's colour.
 */
@Composable
private fun NoteColourSheet(
    state: BottomSheetState,
    note: NoteDetails?,
    guard: OfflineGuard,
    onSave: (NoteColour?) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val offline by guard.isOffline.collectAsState()
    var colour by remember { mutableStateOf(note?.colour) }
    LaunchedEffect(note) { colour = note?.colour }
    BottomSheet(
        state = state,
        onDismiss = { colour = note?.colour },
        title = stringResource(Res.string.notes_colour_title),
        footer = {
            Button(
                text = stringResource(Res.string.notes_colour_save),
                onClick = {
                    guard.guard {
                        onSave(colour)
                        scope.launch { state.hide() }
                    }
                },
                modifier = Modifier.fillMaxWidth().testTag("note-colour-save").offlineDisabled(offline),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text = stringResource(Res.string.notes_colour_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
            ColourSwatchPicker(selected = colour, onSelect = { colour = it }, allowNone = true)
        }
    }
}
