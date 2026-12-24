package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_markdown_editor_invalid_link_address
import com.nothomealone.resources.common_markdown_editor_remove_link
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_link_2_off
import com.nothomealone.resources.notes_mobile_link_add
import com.nothomealone.resources.notes_mobile_link_address
import com.nothomealone.resources.notes_mobile_link_address_example
import com.nothomealone.resources.notes_mobile_link_save
import com.nothomealone.resources.notes_mobile_link_text
import com.nothomealone.resources.notes_mobile_link_title
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTextField
import com.nothomealone.ui.components.PanelTitle
import org.jetbrains.compose.resources.stringResource

/**
 * The link at the selection of [editor], or a new one there: its text and its address, which may be typed without
 * `https://`. An address a link may not have is refused, saying why. A link there already can be removed. The panel
 * starts from the selection as it opens, so call it only while it is open.
 */
@Composable
internal fun linkPanel(
    editor: NoteEditorState,
    onClose: () -> Unit,
): DockPanel {
    val existing = remember { editor.link }
    val initialText = remember { editor.linkText }
    val text = rememberTextFieldState(initialText)
    val address = rememberTextFieldState(existing.orEmpty())
    var invalid by remember { mutableStateOf(false) }
    LaunchedEffect(address) { snapshotFlow { address.text.toString() }.collect { invalid = false } }

    fun save() {
        if (editor.setLink(address.text.toString(), text.text.toString())) onClose() else invalid = true
    }
    val title = stringResource(Res.string.notes_mobile_link_title)
    return DockPanel(
        key = "note-link",
        title = title,
        onClose = onClose,
        hasUnsavedChanges = text.text.toString() != initialText || address.text.toString() != existing.orEmpty(),
        row = {
            DockButtonRow(
                text = stringResource(if (existing == null) Res.string.notes_mobile_link_add else Res.string.notes_mobile_link_save),
                icon = Res.drawable.ic_link,
                onClick = ::save,
                enabled = address.text.isNotBlank(),
                modifier = Modifier.testTag("link-save"),
            )
        },
    ) {
        PanelTitle(title)
        LinkFields(text, address, invalid)
        if (existing != null) {
            OptionRow(
                text = stringResource(Res.string.common_markdown_editor_remove_link),
                icon = Res.drawable.ic_link_2_off,
                onClick = {
                    editor.removeLink()
                    onClose()
                },
                destructive = true,
                modifier = Modifier.testTag("link-remove"),
            )
        }
    }
}

@Composable
private fun LinkFields(
    text: TextFieldState,
    address: TextFieldState,
    invalid: Boolean,
) {
    val textLabel = stringResource(Res.string.notes_mobile_link_text)
    PanelLabel(textLabel)
    PanelTextField(state = text, label = textLabel, placeholder = textLabel, modifier = Modifier.testTag("link-text"))
    val addressLabel = stringResource(Res.string.notes_mobile_link_address)
    PanelLabel(addressLabel)
    PanelTextField(
        state = address,
        label = addressLabel,
        placeholder = stringResource(Res.string.notes_mobile_link_address_example),
        webAddress = true,
        focusOnOpen = true,
        modifier = Modifier.testTag("link-address"),
    )
    if (invalid) PanelError(stringResource(Res.string.common_markdown_editor_invalid_link_address))
}
