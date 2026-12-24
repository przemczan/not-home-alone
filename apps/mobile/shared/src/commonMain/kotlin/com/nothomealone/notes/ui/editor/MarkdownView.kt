package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.rememberTextMeasurer
import com.nothomealone.notes.markdown.MarkdownParser
import com.nothomealone.notes.markdown.isAllowedLinkAddress

/** An address a phone can open by itself; a relative one points into the web app, so it isn't opened. */
private val openableAddress = Regex("^(?:https?|mailto):", RegexOption.IGNORE_CASE)

/**
 * Read-only rendering of note Markdown, same look as the editor (used for a note being read, its versions and the save
 * conflict). Links open via LocalUriHandler.
 *
 * What [comparedWith], another version's Markdown, doesn't have is marked.
 *
 * Only http, https and mailto links open ([isAllowedLinkAddress]); others, such as `javascript:`, show as
 * link text that does nothing. Markdown the editor doesn't make shows as its source, as in [NoteEditor].
 */
@Composable
fun MarkdownView(
    markdown: String,
    modifier: Modifier = Modifier,
    comparedWith: String? = null,
) {
    val look = rememberRichTextLook()
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val indentWidth = rememberIndentWidth(look, measurer)
    val document = remember(markdown) { EditorDocument.from(MarkdownParser.parse(markdown)) }
    val marked =
        remember(document, comparedWith) {
            comparedWith?.let { changedRanges(document.text, EditorDocument.from(MarkdownParser.parse(it)).text) }.orEmpty()
        }
    val rich =
        remember(document, look, density, indentWidth, marked) {
            buildRichText(document, look, density, indentWidth, marked) { href ->
                // LinkAnnotation.Url opens through LocalUriHandler when tapped.
                if (isAllowedLinkAddress(href) && openableAddress.containsMatchIn(href.trim())) LinkAnnotation.Url(href.trim()) else null
            }
        }
    var layout by remember { mutableStateOf<TextLayoutResult?>(null) }
    BasicText(
        text = rich.text,
        modifier = modifier.drawBehind { layout?.let { drawRichTextDecorations(it, rich, look, measurer) } },
        style = look.body.copy(color = look.foreground),
        onTextLayout = { layout = it },
    )
}
