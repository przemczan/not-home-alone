package com.nothomealone.notes.ui.editor

import androidx.compose.runtime.Composable
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_markdown_editor_bold
import com.nothomealone.resources.common_markdown_editor_bulleted_list
import com.nothomealone.resources.common_markdown_editor_heading
import com.nothomealone.resources.common_markdown_editor_italic
import com.nothomealone.resources.common_markdown_editor_link
import com.nothomealone.resources.common_markdown_editor_numbered_list
import com.nothomealone.resources.common_markdown_editor_quote
import com.nothomealone.resources.ic_bold
import com.nothomealone.resources.ic_heading
import com.nothomealone.resources.ic_italic
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_redo_2
import com.nothomealone.resources.ic_text_quote
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.notes_checklist_label
import com.nothomealone.resources.notes_editor_redo
import com.nothomealone.resources.notes_editor_undo
import com.nothomealone.ui.components.DockTool
import org.jetbrains.compose.resources.stringResource

/**
 * The tools that format a note's text, for the dock's row while the member writes ([DockTool]), the most used first.
 * Each is on while the selection of [editor] has that format. [onChecklist] adds the note a checklist, null where it
 * can't have another; [onLink] opens the [linkPanel].
 */
@Composable
internal fun formatTools(
    editor: NoteEditorState,
    onLink: () -> Unit,
    onChecklist: (() -> Unit)?,
): List<DockTool> =
    listOfNotNull(
        DockTool(stringResource(Res.string.common_markdown_editor_bold), Res.drawable.ic_bold, editor.isBold, onClick = editor::toggleBold),
        DockTool(
            stringResource(Res.string.common_markdown_editor_heading),
            Res.drawable.ic_heading,
            editor.isHeading,
            onClick = editor::toggleHeading,
        ),
        DockTool(
            stringResource(Res.string.common_markdown_editor_bulleted_list),
            Res.drawable.ic_list,
            editor.isBulletedList,
            onClick = editor::toggleBulletedList,
        ),
        onChecklist?.let { DockTool(stringResource(Res.string.notes_checklist_label), Res.drawable.ic_list_checks, onClick = it) },
        DockTool(
            stringResource(Res.string.common_markdown_editor_italic),
            Res.drawable.ic_italic,
            editor.isItalic,
            onClick = editor::toggleItalic,
        ),
        DockTool(
            stringResource(Res.string.common_markdown_editor_numbered_list),
            Res.drawable.ic_list_ordered,
            editor.isNumberedList,
            onClick = editor::toggleNumberedList,
        ),
        DockTool(
            stringResource(Res.string.common_markdown_editor_quote),
            Res.drawable.ic_text_quote,
            editor.isQuote,
            onClick = editor::toggleQuote,
        ),
        DockTool(stringResource(Res.string.common_markdown_editor_link), Res.drawable.ic_link, editor.link != null, onClick = onLink),
        DockTool(stringResource(Res.string.notes_editor_undo), Res.drawable.ic_undo_2, enabled = editor.canUndo, onClick = editor::undo),
        DockTool(stringResource(Res.string.notes_editor_redo), Res.drawable.ic_redo_2, enabled = editor.canRedo, onClick = editor::redo),
    )
