package com.nothomealone.notes.ui.editor

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.remember
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextIndent
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme

/**
 * How formatted note text looks, the same in [NoteEditor] and [MarkdownView]: the web's prose
 * (design-system MarkdownEditor/prose.ts) with design 8.3's quote and list spacing. Body text for
 * paragraphs and list items, section titles for headings 1 and 2 and card titles for 3, links in the link
 * colour and underlined, quotes in the muted colour behind a bar.
 */
@Immutable
internal data class RichTextLook(
    val body: TextStyle,
    val heading1: TextStyle,
    val heading2: TextStyle,
    val heading3: TextStyle,
    val foreground: Color,
    val quoteForeground: Color,
    val quoteBar: Color,
    val link: Color,
    /** Behind what a version has and another doesn't. */
    val mark: Color,
    /** Each list level's indent; its marker sits at the end of it, before the text. */
    val listIndent: Dp = NhaSpacing.space6,
    val quoteIndent: Dp = NhaSpacing.space4,
    val quoteBarWidth: Dp = 3.dp,
    val markerGap: Dp = NhaSpacing.space1Point5,
    val bulletSize: Dp = 5.dp,
    val headingSpace: Dp = NhaSpacing.space2,
) {
    fun heading(level: Int): TextStyle =
        when (level) {
            1 -> heading1
            2 -> heading2
            else -> heading3
        }
}

@Composable
internal fun rememberRichTextLook(): RichTextLook {
    val typography = NhaTheme.typography
    val colors = NhaTheme.colors
    return remember(typography, colors) {
        RichTextLook(
            body = typography.body,
            heading1 = typography.sectionTitle,
            heading2 = typography.sectionTitle,
            heading3 = typography.cardTitle,
            foreground = colors.foreground,
            quoteForeground = colors.mutedForeground,
            quoteBar = colors.borderStrong,
            link = colors.link,
            mark = colors.accentPressed,
        )
    }
}

/** The style's line height in sp, from sp or from em of its font size; null when it has none. */
private fun TextStyle.lineHeightInSp(): Float? =
    when {
        lineHeight.isSp -> lineHeight.value
        lineHeight.isEm && fontSize.isSp -> lineHeight.value * fontSize.value
        else -> null
    }

/** What a list item's line shows before its text. */
internal sealed interface ListMarker {
    data class Bullet(
        val depth: Int,
    ) : ListMarker

    data class Number(
        val label: String,
    ) : ListMarker
}

/** A line as drawn: where its text starts in the drawn text, how far it is indented, and its quote bar and list marker. */
internal data class DrawnLine(
    val start: Int,
    val end: Int,
    val indent: Float,
    val quoted: Boolean,
    val marker: ListMarker?,
)

/**
 * A document's text as drawn: the [text] with its styles, its [offsets] from the document's text, and each
 * line's decorations. Each line is a paragraph of its own: it ends with a zero-width space rather than a
 * `\n`, so a paragraph style can't make an extra empty line, and an indented line starts with one space
 * stretched to the indent, as Compose for desktop ignores a paragraph's first-line indent.
 */
internal class RichText(
    val text: AnnotatedString,
    val offsets: OffsetMapping,
    val lines: List<DrawnLine>,
)

private const val LINE_END = '​'
private const val INDENT = ' '

/** The width one [INDENT] space has in [look]'s body text, which the indents stretch. */
@Composable
internal fun rememberIndentWidth(
    look: RichTextLook,
    measurer: TextMeasurer,
): Float = remember(look, measurer) { measurer.measure(INDENT.toString(), look.body).getBoundingBox(0).width }

/**
 * Lays out [document] in [look]. [linkAnnotation], for a read-only view, makes each link's text a link
 * that can be opened. The [marked] ranges of the document's text stand out, as where versions differ.
 */
internal fun buildRichText(
    document: EditorDocument,
    look: RichTextLook,
    density: Density,
    indentWidth: Float,
    marked: List<IntRange> = emptyList(),
    linkAnnotation: ((String) -> LinkAnnotation.Url?)? = null,
): RichText {
    val builder = AnnotatedString.Builder()
    val drawn = mutableListOf<DrawnLine>()
    val transformedStarts = IntArray(document.lines.size)
    val indentCharacters = IntArray(document.lines.size)
    val markers = listMarkers(document)
    val linkStyle = SpanStyle(color = look.link, textDecoration = TextDecoration.Underline)
    with(density) {
        var depth = 0
        document.lines.forEachIndexed { index, line ->
            val style = line.style
            if (line.join == LineJoin.NewBlock) depth = markers[index]?.second ?: 0
            val listIndent = if (style is LineStyle.ListItem) look.listIndent * (depth + 1) else 0.dp
            val indent = (if (line.quoted) look.quoteIndent else 0.dp) + listIndent
            val textStyle = if (style is LineStyle.Heading) look.heading(style.level) else look.body
            val paragraphStart = builder.length
            transformedStarts[index] = paragraphStart
            if (indent > 0.dp) {
                // A single space, stretched by its letter spacing to the indent.
                val stretch = (indent.toPx() - indentWidth).coerceAtLeast(0f).toSp()
                builder.pushStyle(SpanStyle(fontSize = look.body.fontSize, letterSpacing = stretch))
                builder.append(INDENT)
                builder.pop()
                indentCharacters[index] = 1
            }
            val textStart = builder.length
            val lineStart = document.lineStart(index)
            val lineEnd = document.lineEnd(index)
            builder.append(document.text, lineStart, lineEnd)
            builder.append(LINE_END)
            var paragraphStyle = textStyle.toParagraphStyle().copy(textIndent = TextIndent(0.sp, indent.toSp()))
            if (style is LineStyle.Heading && index > 0) {
                // Space above a heading, as the web's prose gives it: a taller line with the text at its bottom.
                // Compose has no paragraph spacing, and a heading is mostly one line.
                val lineHeight = textStyle.lineHeightInSp()
                if (lineHeight != null) {
                    paragraphStyle =
                        paragraphStyle.copy(
                            lineHeight = (lineHeight + look.headingSpace.toSp().value).sp,
                            lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Bottom, LineHeightStyle.Trim.None),
                        )
                }
            }
            builder.addStyle(paragraphStyle, paragraphStart, builder.length)
            builder.addStyle(
                textStyle.toSpanStyle().copy(color = if (line.quoted) look.quoteForeground else look.foreground),
                textStart,
                builder.length,
            )
            if (style != LineStyle.Verbatim) {
                var run = lineStart
                while (run < lineEnd) {
                    val marks = document.marks[run]
                    var runEnd = run + 1
                    while (runEnd < lineEnd && document.marks[runEnd] == marks) runEnd++
                    val from = textStart + run - lineStart
                    val to = textStart + runEnd - lineStart
                    if (marks.bold) builder.addStyle(SpanStyle(fontWeight = NhaFontWeight.weightSemibold), from, to)
                    if (marks.italic) builder.addStyle(SpanStyle(fontStyle = FontStyle.Italic), from, to)
                    marks.link?.let { href ->
                        builder.addStyle(linkStyle, from, to)
                        linkAnnotation?.invoke(href)?.let { builder.addLink(it, from, to) }
                    }
                    run = runEnd
                }
            }
            marked.forEach { range ->
                val from = maxOf(range.first, lineStart)
                val to = minOf(range.last + 1, lineEnd)
                if (from < to) {
                    val mark = SpanStyle(background = look.mark, fontWeight = NhaFontWeight.weightSemibold)
                    builder.addStyle(mark, textStart + from - lineStart, textStart + to - lineStart)
                }
            }
            drawn +=
                DrawnLine(
                    start = textStart,
                    end = textStart + lineEnd - lineStart,
                    indent = indent.toPx(),
                    quoted = line.quoted,
                    marker = if (line.join == LineJoin.NewBlock) markers[index]?.first else null,
                )
        }
    }
    return RichText(builder.toAnnotatedString(), LineOffsets(document, transformedStarts, indentCharacters, builder.length), drawn)
}

/** Each list item's marker and its depth as drawn: numbered lists count from their start, and a depth never skips a level. */
private fun listMarkers(document: EditorDocument): Map<Int, Pair<ListMarker, Int>> {
    val markers = mutableMapOf<Int, Pair<ListMarker, Int>>()
    // Per depth: whether that level's list is numbered, and the number its next item gets.
    val levels = mutableListOf<Pair<Boolean, Int>>()
    var quoted: Boolean? = null
    document.blockStarts().forEach { line ->
        val current = document.lines[line]
        val style = current.style
        if (style !is LineStyle.ListItem || current.quoted != quoted) levels.clear()
        quoted = current.quoted
        if (style !is LineStyle.ListItem) return@forEach
        val depth = style.depth.coerceIn(0, levels.size)
        while (levels.size > depth + 1) levels.removeAt(levels.lastIndex)
        val level = levels.getOrNull(depth)
        val number =
            if (level != null && level.first == style.ordered) {
                level.second
            } else if (style.ordered && style.number > 0) {
                style.number
            } else {
                1
            }
        val next = style.ordered to number + 1
        if (depth < levels.size) levels[depth] = next else levels += next
        markers[line] = (if (style.ordered) ListMarker.Number("$number.") else ListMarker.Bullet(depth)) to depth
    }
    return markers
}

/** Offsets between the document's text and the drawn text, which adds an indent space before some lines. */
private class LineOffsets(
    private val document: EditorDocument,
    private val transformedStarts: IntArray,
    private val indentCharacters: IntArray,
    private val transformedLength: Int,
) : OffsetMapping {
    override fun originalToTransformed(offset: Int): Int {
        val clamped = offset.coerceIn(0, document.text.length)
        val line = document.lineOf(clamped)
        return transformedStarts[line] + indentCharacters[line] + clamped - document.lineStart(line)
    }

    override fun transformedToOriginal(offset: Int): Int {
        if (offset >= transformedLength) return document.text.length
        val line = transformedStarts.indexOfLast { it <= offset }.coerceAtLeast(0)
        val inLine = offset - transformedStarts[line] - indentCharacters[line]
        if (inLine < 0) return document.lineStart(line)
        return (document.lineStart(line) + inLine).coerceAtMost(document.lineEnd(line))
    }
}

/** The text field's view of the document: [rich] while the field shows [source], as it does but for a moment. */
internal class RichTextTransformation(
    private val rich: RichText,
    private val source: String,
) : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText =
        if (text.text == source) TransformedText(rich.text, rich.offsets) else TransformedText(text, OffsetMapping.Identity)

    override fun equals(other: Any?): Boolean = other is RichTextTransformation && other.rich === rich && other.source == source

    override fun hashCode(): Int = rich.hashCode() * 31 + source.hashCode()
}

/** Draws the quote bars and the list markers beside [rich]'s text, laid out as [layout]. */
internal fun DrawScope.drawRichTextDecorations(
    layout: TextLayoutResult,
    rich: RichText,
    look: RichTextLook,
    measurer: TextMeasurer,
) {
    if (layout.layoutInput.text.length != rich.text.length) return
    val barWidth = look.quoteBarWidth.toPx()
    var index = 0
    while (index < rich.lines.size) {
        if (!rich.lines[index].quoted) {
            index++
            continue
        }
        var last = index
        while (last + 1 < rich.lines.size && rich.lines[last + 1].quoted) last++
        val top = layout.getLineTop(layout.getLineForOffset(rich.lines[index].start))
        val bottom = layout.getLineBottom(layout.getLineForOffset(rich.lines[last].end))
        drawRect(look.quoteBar, Offset(0f, top), Size(barWidth, bottom - top))
        index = last + 1
    }
    val gap = look.markerGap.toPx()
    rich.lines.forEach { line ->
        val marker = line.marker ?: return@forEach
        val visualLine = layout.getLineForOffset(line.start)
        val color = if (line.quoted) look.quoteForeground else look.foreground
        when (marker) {
            is ListMarker.Number -> {
                val label = measurer.measure(marker.label, look.body.copy(color = color))
                val x = line.indent - gap - label.size.width
                drawText(label, topLeft = Offset(x, layout.getLineBaseline(visualLine) - label.firstBaseline))
            }

            is ListMarker.Bullet -> {
                val size = look.bulletSize.toPx()
                val center = Offset(line.indent - gap - size / 2, (layout.getLineTop(visualLine) + layout.getLineBottom(visualLine)) / 2)
                when (marker.depth) {
                    0 -> drawCircle(color, size / 2, center)
                    1 -> drawCircle(color, size / 2 - 0.5.dp.toPx(), center, style = Stroke(1.dp.toPx()))
                    else -> drawRect(color, Offset(center.x - size / 2, center.y - size / 2), Size(size, size))
                }
            }
        }
    }
}
