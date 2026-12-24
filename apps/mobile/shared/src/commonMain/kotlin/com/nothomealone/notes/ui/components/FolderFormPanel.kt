package com.nothomealone.notes.ui.components

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.notes.data.FOLDER_NAME_MAX_LENGTH
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_colour_label
import com.nothomealone.resources.notes_folders_change
import com.nothomealone.resources.notes_folders_make
import com.nothomealone.resources.notes_folders_name
import com.nothomealone.resources.notes_folders_new
import com.nothomealone.resources.notes_mobile_folder_form_hint
import com.nothomealone.resources.notes_mobile_folder_save
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import org.jetbrains.compose.resources.stringResource

/** A new folder's colour until the member picks another, as on the web. */
private val NEW_FOLDER_COLOUR: NoteColour = NoteColour.Blue

/**
 * A new folder, or [folder]'s name and colour to change. [onSave] gets the name trimmed and never empty; the caller
 * closes the panel. It starts from the folder as it opens, so call it only while it is open.
 */
@Composable
internal fun folderFormPanel(
    folder: NoteFolder?,
    offline: Boolean,
    onSave: (name: String, colour: NoteColour) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val name = rememberTextFieldState(folder?.name.orEmpty())
    val initialColour = folder?.colour ?: NEW_FOLDER_COLOUR
    var colour by remember { mutableStateOf(initialColour) }
    val typed = name.text.toString().trim()
    val canSave = typed.isNotEmpty() && !offline

    fun save() {
        if (canSave) onSave(typed, colour)
    }
    return DockPanel(
        key = "folder-form",
        title = stringResource(if (folder == null) Res.string.notes_folders_new else Res.string.notes_folders_change),
        onClose = onClose,
        hasUnsavedChanges = typed != folder?.name.orEmpty() || colour != initialColour,
        row = {
            DockButtonRow(
                text = stringResource(if (folder == null) Res.string.notes_folders_make else Res.string.notes_mobile_folder_save),
                onClick = ::save,
                enabled = canSave,
                modifier = Modifier.testTag("folder-form-save"),
            )
        },
    ) {
        PanelNameField(
            state = name,
            placeholder = stringResource(Res.string.notes_folders_name),
            maxLength = FOLDER_NAME_MAX_LENGTH,
            focusOnOpen = folder == null,
            onDone = ::save,
            modifier = Modifier.testTag("folder-form-name"),
        )
        PanelLabel(stringResource(Res.string.notes_colour_label))
        NoteColours(selected = colour, onSelect = { picked -> picked?.let { colour = it } }, allowNone = false)
        PanelHint(stringResource(Res.string.notes_mobile_folder_form_hint))
    }
}
