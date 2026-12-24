package com.nothomealone.notes.ui

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.testTag
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.ui.editor.NoteEditor
import com.nothomealone.notes.ui.editor.NoteEditorState
import com.nothomealone.notes.ui.editor.rememberNoteEditorState
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_mobile_note_write
import com.nothomealone.resources.notes_note_needs_content
import com.nothomealone.resources.notes_note_save_failed
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.drop
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** The note's title and text as the member edits them. */
@Stable
internal class NoteFields(
    val title: TextFieldState,
    val editor: NoteEditorState,
    /** The text changed by the member's typing or a format tool, as Markdown. */
    val onTextChange: (String) -> Unit,
)

/**
 * The fields of the open [note]. They follow the member's draft while one waits, else the note as the server has it, so
 * a reload, Discard mine or a restore by someone else shows straight away. [onChange] gets every change the member makes.
 */
@Composable
internal fun rememberNoteFields(
    note: Note,
    draft: NoteDraft?,
    onChange: (title: String, text: String) -> Unit,
): NoteFields {
    val editor = rememberNoteEditorState(draft?.text ?: note.text)
    val title = rememberTextFieldState(draft?.title ?: note.title)
    val currentOnChange by rememberUpdatedState(onChange)
    val waiting = draft != null
    LaunchedEffect(note.title, note.text, waiting) {
        if (waiting) return@LaunchedEffect
        if (editor.markdown != note.text) editor.setMarkdown(note.text)
        // A title saved trimmed stays as typed, so a space typed before the save isn't taken away.
        if (title.text.toString().trim() != note.title) title.setTextAndPlaceCursorAtEnd(note.title)
    }
    LaunchedEffect(title, editor) {
        snapshotFlow { title.text.toString() }.drop(1).collect { currentOnChange(it, editor.markdown) }
    }
    return remember(title, editor) { NoteFields(title, editor) { text -> currentOnChange(title.text.toString(), text) } }
}

/** The note's text where the member writes it. It takes the focus as they start. */
@Composable
internal fun NoteTextField(
    fields: NoteFields,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    NoteEditor(
        state = fields.editor,
        onChange = fields.onTextChange,
        enabled = enabled,
        placeholder = stringResource(Res.string.notes_mobile_note_write),
        modifier = modifier.fillMaxWidth().focusRequester(focus),
    )
}

/** Why the last save didn't go through, under the text; nothing when it did. */
@Composable
internal fun SaveProblem(state: NoteEditingState) {
    val problem =
        when {
            state.needsContent -> Res.string.notes_note_needs_content
            state.saveFailed -> Res.string.notes_note_save_failed
            else -> return
        }
    SaveProblem(problem)
}

/** What went wrong in the last save, on the page's own edge. */
@Composable
internal fun SaveProblem(problem: StringResource) =
    PanelError(
        text = stringResource(problem),
        modifier = Modifier.padding(horizontal = NhaSpacing.space2).testTag("note-save-problem"),
    )
