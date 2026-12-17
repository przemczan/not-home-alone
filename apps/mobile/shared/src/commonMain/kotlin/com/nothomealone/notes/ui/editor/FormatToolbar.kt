package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_markdown_editor_bold
import com.nothomealone.resources.common_markdown_editor_bulleted_list
import com.nothomealone.resources.common_markdown_editor_heading
import com.nothomealone.resources.common_markdown_editor_italic
import com.nothomealone.resources.common_markdown_editor_link
import com.nothomealone.resources.common_markdown_editor_numbered_list
import com.nothomealone.resources.common_markdown_editor_quote
import com.nothomealone.resources.common_markdown_editor_toolbar
import com.nothomealone.resources.ic_bold
import com.nothomealone.resources.ic_heading_2
import com.nothomealone.resources.ic_italic
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_list
import com.nothomealone.resources.ic_list_ordered
import com.nothomealone.resources.ic_redo_2
import com.nothomealone.resources.ic_text_quote
import com.nothomealone.resources.ic_undo_2
import com.nothomealone.resources.notes_editor_redo
import com.nothomealone.resources.notes_editor_undo
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * The toolbar the note screen docks on top of the keyboard while the editor is focused: Bold, Italic, | Heading, Bulleted list, Numbered list, Quote, Link, | Undo, Redo; scrolls sideways; a button shows as on (selected semantics) while the selection has that format. Link opens a small sheet for the address (LinkSheet).
 *
 * Design 8.3's `.fmt`: 52 dp on the card colour under a hairline, its buttons 48 dp. Each button's content
 * description is its label; the toolbar is tagged `format-toolbar`.
 */
@Composable
fun FormatToolbar(
    state: NoteEditorState,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val scope = rememberCoroutineScope()
    val linkSheet = rememberBottomSheetState()
    val toolbarLabel = stringResource(Res.string.common_markdown_editor_toolbar)
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .height(52.dp)
                .background(colors.card)
                .drawBehind { drawLine(colors.border, Offset(0f, 0f), Offset(size.width, 0f), 1.dp.toPx()) }
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = NhaSpacing.space1)
                .semantics { contentDescription = toolbarLabel }
                .testTag("format-toolbar"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        FormatButton(Res.drawable.ic_bold, stringResource(Res.string.common_markdown_editor_bold), state.isBold, state::toggleBold)
        FormatButton(Res.drawable.ic_italic, stringResource(Res.string.common_markdown_editor_italic), state.isItalic, state::toggleItalic)
        Separator()
        FormatButton(
            Res.drawable.ic_heading_2,
            stringResource(Res.string.common_markdown_editor_heading),
            state.isHeading,
            state::toggleHeading,
        )
        FormatButton(
            Res.drawable.ic_list,
            stringResource(Res.string.common_markdown_editor_bulleted_list),
            state.isBulletedList,
            state::toggleBulletedList,
        )
        FormatButton(
            Res.drawable.ic_list_ordered,
            stringResource(Res.string.common_markdown_editor_numbered_list),
            state.isNumberedList,
            state::toggleNumberedList,
        )
        FormatButton(Res.drawable.ic_text_quote, stringResource(Res.string.common_markdown_editor_quote), state.isQuote, state::toggleQuote)
        FormatButton(
            Res.drawable.ic_link,
            stringResource(Res.string.common_markdown_editor_link),
            selected = state.link != null,
            onClick = { scope.launch { linkSheet.show() } },
        )
        Separator()
        FormatButton(Res.drawable.ic_undo_2, stringResource(Res.string.notes_editor_undo), null, state::undo, enabled = state.canUndo)
        FormatButton(Res.drawable.ic_redo_2, stringResource(Res.string.notes_editor_redo), null, state::redo, enabled = state.canRedo)
    }
    LinkSheet(sheet = linkSheet, editor = state)
}

/** `.fmt .sep`: a 24 dp hairline between the toolbar's groups. */
@Composable
private fun Separator() {
    Box(
        modifier =
            Modifier
                .padding(horizontal = NhaSpacing.space1)
                .width(1.dp)
                .height(NhaSpacing.space6)
                .background(NhaTheme.colors.border),
    )
}

/**
 * A toolbar button: IconButton's 48 dp circle, on the brand's subtle tint while [selected], which it
 * reports as selected; a [selected] of null is a plain action, such as Undo.
 */
@Composable
private fun FormatButton(
    icon: DrawableResource,
    label: String,
    selected: Boolean?,
    onClick: () -> Unit,
    enabled: Boolean = true,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val on = selected == true
    val background =
        when {
            on -> colors.brandSubtle
            enabled && pressed -> colors.accentPressed
            else -> Color.Transparent
        }
    val tint =
        when {
            !enabled -> colors.disabledForeground
            on -> colors.brandSubtleForeground
            else -> colors.foreground
        }
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            Modifier
                // Never takes focus from the editor, which would end its selection, as the web's toolbar keeps it.
                .focusProperties { canFocus = false }
                .size(MinimumTouchTarget)
                .nhaFocusRing(interactionSource, CircleShape)
                .clip(CircleShape)
                .background(background)
                .semantics { if (selected != null) this.selected = on },
    ) {
        Icon(icon = icon, contentDescription = label, tint = tint)
    }
}
