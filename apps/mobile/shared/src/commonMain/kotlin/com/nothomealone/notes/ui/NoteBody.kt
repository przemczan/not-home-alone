package com.nothomealone.notes.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldDecorator
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import com.composeunstyled.Text
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.ui.checklist.ChecklistSection
import com.nothomealone.notes.ui.checklist.SavedChecklist
import com.nothomealone.notes.ui.editor.FormatToolbar
import com.nothomealone.notes.ui.editor.MarkdownView
import com.nothomealone.notes.ui.editor.NoteEditor
import com.nothomealone.notes.ui.editor.rememberNoteEditorState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.notes_banner_dismiss
import com.nothomealone.resources.notes_banner_saved_by
import com.nothomealone.resources.notes_banner_saved_by_unsaved
import com.nothomealone.resources.notes_editor_saving
import com.nothomealone.resources.notes_note_needs_content
import com.nothomealone.resources.notes_note_note_title
import com.nothomealone.resources.notes_note_save_failed
import com.nothomealone.resources.notes_note_saved
import com.nothomealone.resources.notes_note_text
import com.nothomealone.resources.notes_untitled
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.drop
import org.jetbrains.compose.resources.stringResource

/** The top bar's status slot (design 8.3): "Saving…" while a save runs, then "Saved"; nothing while typing. */
@Composable
internal fun RowScope.NoteSaveStatus(state: NoteEditingState) {
    val status =
        when {
            state.saving -> stringResource(Res.string.notes_editor_saving)
            state.saved && !state.hasChanges -> stringResource(Res.string.notes_note_saved)
            else -> return
        }
    Text(
        text = status,
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.subtleForeground,
        modifier = Modifier.padding(horizontal = NhaSpacing.space2).testTag("note-save-status"),
    )
}

/**
 * The open note under the top bar: the Saved by banner, then the title, the text and the checklist. With
 * [canEdit] they are edited in place ([EditableNote]); without, they are read-only with no toolbar.
 */
@Composable
internal fun NoteBody(
    note: Note,
    editingState: NoteEditingState,
    canEdit: Boolean,
    checklist: SavedChecklist,
    guard: OfflineGuard,
    memberName: (String) -> String,
    onChange: (title: String, text: String) -> Unit,
    onDismissBanner: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize()) {
        SavedByBanner(note = note, state = editingState, memberName = memberName, onDismiss = onDismissBanner)
        if (canEdit) {
            EditableNote(note = note, editingState = editingState, checklist = checklist, guard = guard, onChange = onChange)
        } else {
            NoteColumn(modifier = Modifier.weight(1f)) {
                Text(
                    text = note.title.ifBlank { stringResource(Res.string.notes_untitled) },
                    style = NhaTheme.typography.pageTitle,
                    color = NhaTheme.colors.foreground,
                    modifier = TextInset.semantics { heading() },
                )
                MarkdownView(markdown = note.text, modifier = TextInset.fillMaxWidth().testTag("note-view"))
                ChecklistSection(checklist = checklist, canEdit = false, guard = guard)
            }
        }
    }
}

/**
 * "Saved by {name}" (the web's saved-by-banner.tsx) after another member saved the note, until the note moves
 * past their version or it is dismissed. With changes waiting it warns that saving will ask which to keep.
 */
@Composable
private fun SavedByBanner(
    note: Note,
    state: NoteEditingState,
    memberName: (String) -> String,
    onDismiss: () -> Unit,
) {
    val othersSave = state.othersSave ?: return
    if (othersSave.version < note.version) return
    val draft = state.draft
    val unsaved = draft != null && othersSave.version > draft.baseVersion
    val name = memberName(othersSave.savedBy)
    Alert(
        text =
            stringResource(
                if (unsaved) Res.string.notes_banner_saved_by_unsaved else Res.string.notes_banner_saved_by,
                name,
            ),
        variant = if (unsaved) AlertVariant.Warning else AlertVariant.Info,
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2).testTag("saved-by-banner"),
        action = {
            IconButton(
                icon = Res.drawable.ic_x,
                contentDescription = stringResource(Res.string.notes_banner_dismiss),
                onClick = onDismiss,
            )
        },
    )
}

/**
 * The title and the text edited in place, the checklist under them, and the format toolbar on the keyboard
 * while the text is being edited. What is shown follows the member's draft while one waits, else the note as
 * the server has it, so a reload, Discard mine or a restore by someone else shows straight away. Offline the
 * fields are turned off, and a tap on them says why.
 */
@Composable
private fun ColumnScope.EditableNote(
    note: Note,
    editingState: NoteEditingState,
    checklist: SavedChecklist,
    guard: OfflineGuard,
    onChange: (title: String, text: String) -> Unit,
) {
    val draft = editingState.draft
    val editor = rememberNoteEditorState(draft?.text ?: note.text)
    val title = rememberTextFieldState(draft?.title ?: note.title)
    val currentOnChange by rememberUpdatedState(onChange)
    val offline by guard.isOffline.collectAsState()
    var editorFocused by remember { mutableStateOf(false) }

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

    Column(
        modifier =
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars).only(WindowInsetsSides.Bottom)),
    ) {
        NoteColumn(modifier = Modifier.weight(1f)) {
            Box(modifier = TextInset) {
                Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5)) {
                    TitleField(state = title, enabled = !offline)
                    NoteEditor(
                        state = editor,
                        onChange = { text -> currentOnChange(title.text.toString(), text) },
                        enabled = !offline,
                        placeholder = stringResource(Res.string.notes_note_text),
                        modifier = Modifier.fillMaxWidth().onFocusChanged { editorFocused = it.hasFocus },
                    )
                }
                if (offline) OfflineCover(guard = guard, modifier = Modifier.matchParentSize())
            }
            if (editingState.needsContent) {
                Alert(text = stringResource(Res.string.notes_note_needs_content), variant = AlertVariant.Danger, modifier = TextInset)
            } else if (editingState.saveFailed) {
                Alert(text = stringResource(Res.string.notes_note_save_failed), variant = AlertVariant.Danger, modifier = TextInset)
            }
            ChecklistSection(checklist = checklist, canEdit = true, guard = guard)
        }
        if (editorFocused && !offline) FormatToolbar(state = editor, modifier = Modifier.fillMaxWidth())
    }
}

/**
 * The note's parts, one under another, scrolling as a whole, edge to edge: the checklist's rows inset
 * themselves so a whole row takes a tap, and the other parts take [TextInset].
 */
@Composable
internal fun NoteColumn(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(vertical = NhaSpacing.space3),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        content = content,
    )
}

/** The note's title as its headline, up to 200 characters; [placeholder], "Title", shows while it is empty. */
@Composable
internal fun TitleField(
    state: TextFieldState,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    placeholder: String = stringResource(Res.string.notes_note_note_title),
) {
    val style = NhaTheme.typography.pageTitle
    BasicTextField(
        state = state,
        enabled = enabled,
        inputTransformation = TitleLimit,
        lineLimits = TextFieldLineLimits.MultiLine(),
        textStyle = style.copy(color = NhaTheme.colors.foreground),
        cursorBrush = SolidColor(NhaTheme.colors.indicator),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Next),
        modifier = modifier.fillMaxWidth().semantics { contentDescription = placeholder }.testTag("note-title"),
        decorator =
            TextFieldDecorator { field ->
                Box {
                    if (state.text.isEmpty()) Text(text = placeholder, style = style, color = NhaTheme.colors.subtleForeground)
                    field()
                }
            },
    )
}

/** Over the turned-off fields while offline: a tap shows the offline snackbar (design 11.9). */
@Composable
internal fun OfflineCover(
    guard: OfflineGuard,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier =
            modifier
                .testTag("note-offline-cover")
                .clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) { guard.guard {} },
    )
}

/** A [NoteColumn] part's inset from the screen's edges, the checklist's rows' own. */
internal val TextInset: Modifier = Modifier.padding(horizontal = NhaSpacing.space4)

private val TitleLimit = InputTransformation.maxLength(NOTE_TITLE_MAX_LENGTH)
