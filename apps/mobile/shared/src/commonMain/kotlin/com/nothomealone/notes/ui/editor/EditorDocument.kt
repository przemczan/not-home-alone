package com.nothomealone.notes.ui.editor

import com.nothomealone.notes.markdown.MarkdownBlock
import com.nothomealone.notes.markdown.MarkdownDocument
import com.nothomealone.notes.markdown.MarkdownInline
import com.nothomealone.notes.markdown.MarkdownMarks
import com.nothomealone.notes.markdown.MarkdownWriter

/** The marks on one character of the editor's text; [literal] keeps Markdown the editor doesn't make as its source. */
internal data class CharMarks(
    val bold: Boolean = false,
    val italic: Boolean = false,
    val link: String? = null,
    val literal: Boolean = false,
) {
    fun toMarkdownMarks(): MarkdownMarks = MarkdownMarks(bold, italic, link)

    companion object {
        val None = CharMarks()

        fun of(
            marks: MarkdownMarks,
            literal: Boolean = false,
        ): CharMarks = CharMarks(marks.bold, marks.italic, marks.link, literal)
    }
}

/** What a line of the editor's text is part of. */
internal sealed interface LineStyle {
    data object Paragraph : LineStyle

    data class Heading(
        val level: Int,
    ) : LineStyle

    /** A list item [depth] levels deep; [number] counts only on the first item of a numbered list. */
    data class ListItem(
        val ordered: Boolean,
        val depth: Int,
        val number: Int = 1,
    ) : LineStyle

    /** Markdown the editor doesn't make, edited as its source. */
    data object Verbatim : LineStyle
}

/** How a line follows the line before it. */
internal enum class LineJoin {
    /** It starts a block of its own (the member pressed Enter). */
    NewBlock,

    /** It goes on with the block before, after a hard line break. */
    HardBreak,

    /** It goes on with the block before, after a soft line break, or a verbatim block's next line. */
    SoftBreak,
}

/** A `\n`-separated line of the editor's text: its block's style, whether it is quoted, and how it joins the line before. */
internal data class EditorLine(
    val style: LineStyle,
    val quoted: Boolean = false,
    val join: LineJoin = LineJoin.NewBlock,
)

/**
 * The note as the editor holds it: the plain [text] the member edits, with a [marks] entry for each of its
 * characters and a [lines] entry for each of its `\n`-separated lines. A block is a line that starts one
 * ([LineJoin.NewBlock]) and the lines that go on with it, which share its style. Kept in plain Kotlin, apart
 * from Compose, so every edit is unit-testable.
 */
internal data class EditorDocument(
    val text: String,
    val marks: List<CharMarks>,
    val lines: List<EditorLine>,
) {
    init {
        require(marks.size == text.length) { "A mark for each character" }
        require(lines.size == text.count { it == '\n' } + 1) { "A line style for each line" }
    }

    /** Where each line starts in [text]. */
    val lineStarts: IntArray by lazy {
        val starts = IntArray(lines.size)
        var line = 1
        text.forEachIndexed { index, char -> if (char == '\n') starts[line++] = index + 1 }
        starts
    }

    fun lineStart(line: Int): Int = lineStarts[line]

    /** Where [line]'s text ends, before its `\n`. */
    fun lineEnd(line: Int): Int = if (line + 1 < lines.size) lineStarts[line + 1] - 1 else text.length

    /** The line [offset] is on; an offset at a line's end is on that line. */
    fun lineOf(offset: Int): Int {
        var low = 0
        var high = lines.lastIndex
        while (low < high) {
            val middle = (low + high + 1) / 2
            if (lineStarts[middle] <= offset) low = middle else high = middle - 1
        }
        return low
    }

    /** The first and last line of the block [line] is part of. */
    fun blockOf(line: Int): IntRange {
        var first = line
        while (first > 0 && lines[first].join != LineJoin.NewBlock) first--
        var last = line
        while (last + 1 < lines.size && lines[last + 1].join != LineJoin.NewBlock) last++
        return first..last
    }

    /** The first line of each block, in order. */
    fun blockStarts(): List<Int> = lines.indices.filter { lines[it].join == LineJoin.NewBlock }

    /** The document as Markdown's model, for [MarkdownWriter]. */
    fun toMarkdown(): MarkdownDocument {
        val blocks = mutableListOf<MarkdownBlock>()
        var quote: MutableList<MarkdownBlock>? = null
        blockStarts().forEach { first ->
            val range = blockOf(first)
            val line = lines[first]
            val block =
                when (val style = line.style) {
                    LineStyle.Paragraph -> MarkdownBlock.Paragraph(inlines(range))
                    is LineStyle.Heading -> MarkdownBlock.Heading(style.level, inlines(range))
                    is LineStyle.ListItem -> MarkdownBlock.ListItem(style.ordered, style.depth, inlines(range), style.number)
                    LineStyle.Verbatim -> MarkdownBlock.Verbatim(text.substring(lineStart(range.first), lineEnd(range.last)))
                }
            if (line.quoted) {
                val open = quote ?: mutableListOf<MarkdownBlock>().also { blocks += MarkdownBlock.Quote(it) }
                open += block
                quote = open
            } else {
                quote = null
                blocks += block
            }
        }
        return MarkdownDocument(blocks)
    }

    /** The runs of a block's text, with its lines' breaks. */
    private fun inlines(lineRange: IntRange): List<MarkdownInline> {
        val runs = mutableListOf<MarkdownInline>()
        val run = StringBuilder()
        var runMarks: CharMarks? = null

        fun flush() {
            val marks = runMarks ?: return
            if (run.isNotEmpty()) {
                runs +=
                    if (marks.literal) {
                        MarkdownInline.Literal(run.toString(), marks.toMarkdownMarks())
                    } else {
                        MarkdownInline.Text(run.toString(), marks.toMarkdownMarks())
                    }
            }
            run.clear()
            runMarks = null
        }

        fun add(
            char: Char,
            marks: CharMarks,
        ) {
            if (marks != runMarks) flush()
            runMarks = marks
            run.append(char)
        }
        for (line in lineRange) {
            val start = lineStart(line)
            if (line != lineRange.first) {
                if (lines[line].join == LineJoin.HardBreak) {
                    flush()
                    runs += MarkdownInline.HardBreak
                } else {
                    // A soft break inside a marked run stays inside it, as the web keeps it.
                    val before = marks.getOrNull(start - 2)
                    val after = if (start < lineEnd(line)) marks[start] else null
                    add('\n', if (before != null && before == after) before else CharMarks.None)
                }
            }
            for (index in start until lineEnd(line)) add(text[index], marks[index])
        }
        flush()
        return runs
    }

    companion object {
        /** An empty note: one empty paragraph to type in. */
        val Empty = EditorDocument("", emptyList(), listOf(EditorLine(LineStyle.Paragraph)))

        /** The editor's document for [document]. A quote inside a quote is kept as its Markdown, edited as text. */
        fun from(document: MarkdownDocument): EditorDocument {
            val builder = Builder()
            document.blocks.forEach { builder.block(it, quoted = false) }
            return builder.build()
        }
    }

    private class Builder {
        private val text = StringBuilder()
        private val marks = mutableListOf<CharMarks>()
        private val lines = mutableListOf<EditorLine>()

        fun build(): EditorDocument = if (lines.isEmpty()) Empty else EditorDocument(text.toString(), marks.toList(), lines.toList())

        private fun line(line: EditorLine) {
            if (lines.isNotEmpty()) {
                text.append('\n')
                marks += CharMarks.None
            }
            lines += if (lines.isEmpty()) line.copy(join = LineJoin.NewBlock) else line
        }

        fun block(
            block: MarkdownBlock,
            quoted: Boolean,
        ) {
            when (block) {
                is MarkdownBlock.Paragraph -> {
                    content(block.content, LineStyle.Paragraph, quoted)
                }

                is MarkdownBlock.Heading -> {
                    content(block.content, LineStyle.Heading(block.level), quoted)
                }

                is MarkdownBlock.ListItem -> {
                    content(block.content, LineStyle.ListItem(block.ordered, block.depth, block.number), quoted)
                }

                is MarkdownBlock.Verbatim -> {
                    verbatim(block.source, quoted)
                }

                is MarkdownBlock.Quote -> {
                    if (quoted) {
                        verbatim(MarkdownWriter.write(MarkdownDocument(listOf(block))), quoted = true)
                    } else {
                        block.blocks.forEach { block(it, quoted = true) }
                    }
                }
            }
        }

        private fun verbatim(
            source: String,
            quoted: Boolean,
        ) {
            source.split('\n').forEachIndexed { index, part ->
                line(EditorLine(LineStyle.Verbatim, quoted, if (index == 0) LineJoin.NewBlock else LineJoin.SoftBreak))
                part.forEach { char ->
                    text.append(char)
                    marks += CharMarks.None
                }
            }
        }

        private fun content(
            content: List<MarkdownInline>,
            style: LineStyle,
            quoted: Boolean,
        ) {
            line(EditorLine(style, quoted, LineJoin.NewBlock))
            content.forEach { inline ->
                when (inline) {
                    MarkdownInline.HardBreak -> line(EditorLine(style, quoted, LineJoin.HardBreak))
                    is MarkdownInline.Text -> chars(inline.text, CharMarks.of(inline.marks), style, quoted)
                    is MarkdownInline.Literal -> chars(inline.source, CharMarks.of(inline.marks, literal = true), style, quoted)
                }
            }
        }

        private fun chars(
            value: String,
            charMarks: CharMarks,
            style: LineStyle,
            quoted: Boolean,
        ) {
            value.forEach { char ->
                if (char == '\n') {
                    line(EditorLine(style, quoted, LineJoin.SoftBreak))
                } else {
                    text.append(char)
                    marks += charMarks
                }
            }
        }
    }
}
