package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_markdown_editor_cancel
import com.nothomealone.resources.common_markdown_editor_invalid_link_address
import com.nothomealone.resources.common_markdown_editor_link_address
import com.nothomealone.resources.common_markdown_editor_link_dialog_title
import com.nothomealone.resources.common_markdown_editor_remove_link
import com.nothomealone.resources.common_markdown_editor_save_link
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Adds, changes or removes the link at the editor's selection, as the web's LinkDialog: the Link address,
 * normalised on Save (`example.com` becomes `https://example.com`) and refused with "Use an address that
 * starts with https://, http:// or mailto:." unless allowed. With nothing selected and no link at the
 * cursor, the address goes in as the link's text. Remove link shows on a link. Each opening starts from the
 * link at the selection. The field is tagged `link-sheet-address`, the buttons `link-sheet-save` and
 * `link-sheet-remove`.
 */
@Composable
internal fun LinkSheet(
    sheet: BottomSheetState,
    editor: NoteEditorState,
) {
    val scope = rememberCoroutineScope()
    val address = rememberTextFieldState()
    var invalid by remember { mutableStateOf(false) }
    var onLink by remember { mutableStateOf(false) }

    // Each opening reads the link at the selection then, not as it changes underneath the sheet.
    LaunchedEffect(sheet) {
        snapshotFlow { sheet.isVisible }.collect { visible ->
            if (visible) {
                val link = editor.link
                onLink = link != null
                address.setTextAndPlaceCursorAtEnd(link.orEmpty())
                invalid = false
            }
        }
    }
    LaunchedEffect(address) { snapshotFlow { address.text.toString() }.collect { invalid = false } }

    fun close() {
        scope.launch { sheet.hide() }
    }

    fun save() {
        if (editor.setLink(address.text.toString())) close() else invalid = true
    }

    BottomSheet(
        state = sheet,
        onDismiss = {},
        title = stringResource(Res.string.common_markdown_editor_link_dialog_title),
        footer = {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                if (onLink) {
                    Button(
                        text = stringResource(Res.string.common_markdown_editor_remove_link),
                        onClick = {
                            editor.removeLink()
                            close()
                        },
                        variant = ButtonVariant.DangerGhost,
                        modifier = Modifier.testTag("link-sheet-remove"),
                    )
                }
                Button(
                    text = stringResource(Res.string.common_markdown_editor_cancel),
                    onClick = ::close,
                    variant = ButtonVariant.Secondary,
                    modifier = Modifier.weight(1f),
                )
                Button(
                    text = stringResource(Res.string.common_markdown_editor_save_link),
                    onClick = ::save,
                    modifier = Modifier.weight(1f).testTag("link-sheet-save"),
                )
            }
        },
    ) {
        Column(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2)) {
            Field(
                label = stringResource(Res.string.common_markdown_editor_link_address),
                error = if (invalid) stringResource(Res.string.common_markdown_editor_invalid_link_address) else null,
            ) { control ->
                Input(
                    state = address,
                    field = control,
                    modifier = Modifier.testTag("link-sheet-address"),
                    keyboardOptions =
                        KeyboardOptions(
                            keyboardType = KeyboardType.Uri,
                            imeAction = ImeAction.Done,
                            autoCorrectEnabled = false,
                        ),
                    onKeyboardAction = { save() },
                )
            }
        }
    }
}
