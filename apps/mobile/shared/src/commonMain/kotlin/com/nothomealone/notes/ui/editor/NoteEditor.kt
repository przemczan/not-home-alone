package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.rememberTextMeasurer
import com.composeunstyled.Text
import com.nothomealone.ui.theme.NhaTheme

/**
 * The note's text, edited as formatted text; calls onChange with the new Markdown after each edit by the member (not after setMarkdown).
 *
 * Our own field over [BasicTextField] (design 8.3): the member edits plain text, one line per block, while
 * [NoteEditorState] keeps each line's block format and each character's marks in step, so `**` and `#`
 * never show. Bullets, numbers and quote bars are drawn beside the text, not typed in it. Enter in a list
 * item makes the next item, and on an empty one leaves the list; Backspace at the start of a list item, a
 * heading or a quote takes its format off. [placeholder] shows while the note is empty. Tagged
 * `note-editor`.
 */
@Composable
fun NoteEditor(
    state: NoteEditorState,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    placeholder: String? = null,
) {
    val look = rememberRichTextLook()
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val indentWidth = rememberIndentWidth(look, measurer)
    val document = state.document
    val rich = remember(document, look, density, indentWidth) { buildRichText(document, look, density, indentWidth) }
    val transformation = remember(rich, document) { RichTextTransformation(rich, document.text) }
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }

    val currentOnChange by rememberUpdatedState(onChange)
    DisposableEffect(state) {
        state.onEdit = { currentOnChange(it) }
        onDispose { state.onEdit = null }
    }

    BasicTextField(
        value = state.value,
        onValueChange = state::onValueChange,
        modifier = modifier.testTag("note-editor"),
        enabled = enabled,
        textStyle = look.body.copy(color = look.foreground),
        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
        visualTransformation = transformation,
        onTextLayout = { layout = it },
        cursorBrush = SolidColor(NhaTheme.colors.indicator),
        decorationBox = { innerTextField ->
            Box(modifier = Modifier.drawBehind { layout?.let { drawRichTextDecorations(it, rich, look, measurer) } }) {
                val first = document.lines.first()
                if (placeholder != null && document.text.isEmpty() && first.style == LineStyle.Paragraph && !first.quoted) {
                    Text(text = placeholder, style = look.body, color = NhaTheme.colors.subtleForeground)
                }
                innerTextField()
            }
        },
    )
}
