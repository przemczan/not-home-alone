package com.nothomealone.notes.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.ui.components.folderFormPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_palette
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.notes_colour_label
import com.nothomealone.resources.notes_filing_folder
import com.nothomealone.resources.notes_filing_pin
import com.nothomealone.resources.notes_mobile_note_everyone_can_change
import com.nothomealone.resources.notes_mobile_note_move_to
import com.nothomealone.resources.notes_new_note_checklist_title
import com.nothomealone.resources.notes_new_note_create
import com.nothomealone.resources.notes_new_note_title
import com.nothomealone.resources.notes_share_label
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionSwitchRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelTitle
import org.jetbrains.compose.resources.stringResource

/**
 * The panel open for a new note through [panels], or null: its options, or its colour or folder over them. What is picked
 * waits in [draft] until the note is made, so all but a new folder works [offline] too.
 */
@Composable
internal fun newNotePanel(
    panels: NotePanels,
    draft: NewNoteDraft,
    state: NewNoteState,
    folders: List<NoteFolder>,
    offline: Boolean,
): DockPanel? {
    val back = { panels.show(NotePanel.Options) }
    return when (panels.open) {
        NotePanel.Options -> {
            newNoteOptionsPanel(panels, draft, state, offline)
        }

        NotePanel.Colour -> {
            colourPickPanel(
                initial = state.options.colour,
                onPicked = { colour ->
                    draft.choose { it.copy(colour = colour) }
                    back()
                },
                onClose = back,
            )
        }

        NotePanel.Folder -> {
            folderPickPanel(
                folders = folders,
                pick = rememberFolderPick(state.options.folderId),
                act = stringResource(Res.string.notes_mobile_note_move_to),
                onPicked = { folder ->
                    draft.choose { it.copy(folderId = folder?.id) }
                    back()
                },
                onNewFolder = { panels.show(NotePanel.NewFolder) },
                onClose = back,
            )
        }

        NotePanel.NewFolder -> {
            folderFormPanel(
                folder = null,
                offline = offline,
                onSave = { name, colour ->
                    draft.makeFolder(name, colour)
                    back()
                },
                onClose = { panels.show(NotePanel.Folder) },
            )
        }

        // None open: the other panels are for a note already made.
        else -> {
            null
        }
    }
}

@Composable
private fun newNoteOptionsPanel(
    panels: NotePanels,
    draft: NewNoteDraft,
    state: NewNoteState,
    offline: Boolean,
): DockPanel {
    val options = state.options
    val title = stringResource(if (draft.isChecklist) Res.string.notes_new_note_checklist_title else Res.string.notes_new_note_title)
    return DockPanel(
        key = "new-note-options",
        title = title,
        onClose = panels::close,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.notes_new_note_create),
                onClick = {
                    panels.close()
                    draft.done()
                },
                enabled = state.hasContent && !offline,
                modifier = Modifier.testTag("new-note-save"),
            )
        },
    ) {
        val dock = LocalDockState.current
        PanelTitle(title)
        OptionTiles(
            listOf(
                OptionTile(stringResource(Res.string.notes_filing_pin), Res.drawable.ic_pin, selected = options.pinned) {
                    draft.choose { it.copy(pinned = !it.pinned) }
                },
                OptionTile(
                    stringResource(Res.string.notes_filing_folder),
                    Res.drawable.ic_folder,
                ) { dock.closeThen { panels.show(NotePanel.Folder) } },
                OptionTile(
                    stringResource(Res.string.notes_colour_label),
                    Res.drawable.ic_palette,
                ) { dock.closeThen { panels.show(NotePanel.Colour) } },
            ),
        )
        OptionSwitchRow(
            text = stringResource(Res.string.notes_share_label),
            icon = Res.drawable.ic_users,
            checked = options.shared,
            onCheckedChange = { shared -> draft.choose { it.copy(shared = shared) } },
            supporting = stringResource(Res.string.notes_mobile_note_everyone_can_change),
            modifier = Modifier.testTag("new-note-share"),
        )
    }
}
