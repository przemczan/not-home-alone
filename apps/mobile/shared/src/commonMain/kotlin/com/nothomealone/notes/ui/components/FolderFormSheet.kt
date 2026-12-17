package com.nothomealone.notes.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.composeunstyled.Text
import com.nothomealone.notes.data.FOLDER_NAME_MAX_LENGTH
import com.nothomealone.notes.data.NoteColour
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_colour_label
import com.nothomealone.resources.notes_folders_name
import com.nothomealone.resources.notes_folders_needs_name
import com.nothomealone.resources.notes_folders_private
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/** A new folder's colour until the member picks another, as on the web. */
internal val NEW_FOLDER_COLOUR: NoteColour = NoteColour.Blue

/**
 * New folder, or Rename and colour (design 8.2): the folder's Name, 1 to [FOLDER_NAME_MAX_LENGTH]
 * characters once trimmed, saying "Give the folder a name." when submitted without one, and the eight
 * colours. [confirmLabel] ("Make the folder" or "Save") calls [onSave] with the trimmed name and the
 * colour, guarded by [guard] while offline, and closes the sheet. Each opening starts from [initialName]
 * and [initialColour]. [onDismiss] follows once the sheet is off screen. The name field is tagged
 * `folder-form-name` and the button `folder-form-save`.
 */
@Composable
internal fun FolderFormSheet(
    state: BottomSheetState,
    title: String,
    confirmLabel: String,
    initialName: String,
    initialColour: NoteColour,
    guard: OfflineGuard,
    onSave: (name: String, colour: NoteColour) -> Unit,
    onDismiss: () -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val offline by guard.isOffline.collectAsState()
    val name = rememberTextFieldState(initialName)
    var colour by remember { mutableStateOf(initialColour) }
    var needsName by remember { mutableStateOf(false) }

    fun reset() {
        name.setTextAndPlaceCursorAtEnd(initialName)
        colour = initialColour
        needsName = false
    }
    LaunchedEffect(initialName, initialColour) { reset() }
    LaunchedEffect(name) {
        snapshotFlow { name.text.isNotBlank() }.collect { if (it) needsName = false }
    }

    fun submit() {
        val trimmed = name.text.trim().toString()
        needsName = trimmed.isEmpty()
        if (needsName) return
        guard.guard {
            onSave(trimmed, colour)
            scope.launch { state.hide() }
        }
    }
    BottomSheet(
        state = state,
        onDismiss = {
            reset()
            onDismiss()
        },
        title = title,
        footer = {
            Button(
                text = confirmLabel,
                onClick = ::submit,
                modifier = Modifier.fillMaxWidth().testTag("folder-form-save").offlineDisabled(offline),
            )
        },
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Field(
                label = stringResource(Res.string.notes_folders_name),
                error = if (needsName) stringResource(Res.string.notes_folders_needs_name) else null,
            ) { control ->
                Input(
                    state = name,
                    field = control,
                    modifier = Modifier.testTag("folder-form-name"),
                    inputTransformation = InputTransformation.maxLength(FOLDER_NAME_MAX_LENGTH),
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                    onKeyboardAction = { submit() },
                )
            }
            Field(label = stringResource(Res.string.notes_colour_label)) {
                ColourSwatchPicker(selected = colour, onSelect = { chosen -> chosen?.let { colour = it } }, allowNone = false)
            }
            Text(
                text = stringResource(Res.string.notes_folders_private),
                style = NhaTheme.typography.caption,
                color = NhaTheme.colors.mutedForeground,
            )
        }
    }
}
