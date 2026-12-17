package com.nothomealone.notes.markdown

/**
 * Writes a [MarkdownDocument] as Markdown in the exact form the web's Tiptap editor writes
 * (`@tiptap/markdown` and the starter kit's `renderMarkdown`), so a note saved on the phone diffs cleanly
 * on the web: `-` bullets, `1.` numbers counting from the list's start, `**bold**`, `*italic*`,
 * `[text](address)`, `## ` headings, `> ` quotes, two spaces before a hard break, a blank line between
 * blocks, nested items indented under their parent's marker, and `\` before `` \ ` * _ [ ] ~ ``.
 *
 * Where Tiptap's form would read back as something else, the writer departs from it: text that would start
 * a heading, a list or a rule (`# `, `- `, `1. `, `---`) has its first character escaped, and a bold or
 * italic that has to close and open again across another mark's end opens again in HTML, as Tiptap does,
 * but nests correctly.
 */
object MarkdownWriter {
    /** The Markdown of [document]; empty when it holds no text. */
    fun write(document: MarkdownDocument): String {
        val markdown = blocks(document.blocks).joinToString("\n\n")
        return if (isEmptyOutput(markdown)) "" else markdown
    }
}

/** Tiptap writes a document of only blank lines as no text at all. */
private fun isEmptyOutput(markdown: String): Boolean = markdown.replace(EMPTY_PARAGRAPH, "").replace(' ', ' ').isBlank()

/** How Tiptap writes an empty paragraph that follows another, so the blank lines add up again. */
private const val EMPTY_PARAGRAPH = "&nbsp;"

/** The blocks as Tiptap's nodes: consecutive list items make one list node. */
private fun blocks(blocks: List<MarkdownBlock>): List<String> {
    val rendered = mutableListOf<String>()
    var previous: MarkdownBlock? = null
    var index = 0
    while (index < blocks.size) {
        val block = blocks[index]
        if (block is MarkdownBlock.ListItem) {
            var end = index + 1
            while (end < blocks.size) {
                val next = blocks[end] as? MarkdownBlock.ListItem ?: break
                // A top-level item of the other kind starts another list.
                if (next.depth <= 0 && next.ordered != block.ordered) break
                end++
            }
            @Suppress("UNCHECKED_CAST")
            rendered += list(blocks.subList(index, end) as List<MarkdownBlock.ListItem>)
            previous = blocks[end - 1]
            index = end
            continue
        }
        rendered +=
            when (block) {
                is MarkdownBlock.Paragraph -> {
                    if (block.content.isNotEmpty()) {
                        inline(block.content)
                    } else if (previous is MarkdownBlock.Paragraph && previous.content.isEmpty()) {
                        EMPTY_PARAGRAPH
                    } else {
                        ""
                    }
                }

                is MarkdownBlock.Heading -> {
                    "#".repeat(block.level) + " " + inline(block.content)
                }

                is MarkdownBlock.Quote -> {
                    blocks(block.blocks).joinToString("\n>\n") { child ->
                        child.split('\n').joinToString("\n") { line -> if (line.isBlank()) ">" else "> $line" }
                    }
                }

                is MarkdownBlock.Verbatim -> {
                    block.source
                }

                is MarkdownBlock.ListItem -> {
                    error("Lists are written above")
                }
            }
        previous = block
        index++
    }
    return rendered
}

private class ListNode(
    val item: MarkdownBlock.ListItem,
) {
    val children = mutableListOf<ListGroup>()
}

private class ListGroup(
    val ordered: Boolean,
    val start: Int,
) {
    val nodes = mutableListOf<ListNode>()
}

/** A list and the lists nested in it, from flat items; an item never nests more than one level below the one before. */
private fun list(items: List<MarkdownBlock.ListItem>): String {
    val first = items.first()
    // Tiptap starts a list at 1 when its start is 0, as `0 || 1` is 1.
    val top = ListGroup(first.ordered, startOf(first))
    val levels = mutableListOf(top)
    items.forEach { item ->
        // An item nests only under one written before it, so a list whose first item lost its parent (the
        // parent made a paragraph) still writes every item.
        val deepest = if (levels.last().nodes.isEmpty()) levels.lastIndex else levels.size
        val depth = item.depth.coerceIn(0, deepest)
        while (levels.size > depth + 1) levels.removeAt(levels.lastIndex)
        val current = levels.getOrNull(depth)
        val group =
            if (current != null && current.ordered == item.ordered) {
                current
            } else {
                ListGroup(item.ordered, startOf(item)).also { created ->
                    levels
                        .getOrNull(depth - 1)
                        ?.nodes
                        ?.lastOrNull()
                        ?.children
                        ?.add(created)
                    if (depth < levels.size) levels[depth] = created else levels += created
                }
            }
        group.nodes += ListNode(item)
    }
    return group(top, level = 0)
}

private fun startOf(item: MarkdownBlock.ListItem): Int = if (item.ordered && item.number > 0) item.number else 1

private fun group(
    group: ListGroup,
    level: Int,
): String =
    group.nodes
        .mapIndexed { index, node ->
            val prefix = if (group.ordered) "${group.start + index}. " else "- "
            val content = node.item.content
            // A nested empty item would read back as no item at all.
            val main = if (content.isEmpty() && level > 0) EMPTY_PARAGRAPH else inline(content)
            val indent = if (group.ordered) " ".repeat(maxOf(2, prefix.length)) else "  "
            buildString {
                append(prefix).append(main)
                node.children.forEach { child ->
                    append('\n')
                    append(group(child, level + 1).split('\n').joinToString("\n") { indent + it })
                }
            }
        }.joinToString("\n")

private enum class MarkKind { Link, Bold, Italic }

private data class Mark(
    val kind: MarkKind,
    val href: String? = null,
)

private fun MarkdownMarks.toList(): List<Mark> =
    buildList {
        if (link != null) add(Mark(MarkKind.Link, link))
        if (bold) add(Mark(MarkKind.Bold))
        if (italic) add(Mark(MarkKind.Italic))
    }

private fun MarkdownMarks.intersect(other: MarkdownMarks): MarkdownMarks =
    MarkdownMarks(bold && other.bold, italic && other.italic, link?.takeIf { it == other.link })

private sealed interface Piece {
    data class Content(
        val text: String,
        val marks: MarkdownMarks,
        val literal: Boolean,
    ) : Piece

    data object Break : Piece
}

/**
 * The runs, with each marked run's leading and trailing whitespace moved outside its marks, as Tiptap's
 * `expelMarkWhitespace` does: whitespace keeps a mark only when the text on both sides has it.
 */
private fun pieces(content: List<MarkdownInline>): List<Piece> {
    val pieces =
        content
            .flatMap { inline ->
                when (inline) {
                    MarkdownInline.HardBreak -> {
                        listOf(Piece.Break)
                    }

                    is MarkdownInline.Literal -> {
                        listOf(Piece.Content(inline.source, inline.marks, literal = true))
                    }

                    is MarkdownInline.Text -> {
                        val trimmed = inline.text.trim()
                        if (inline.marks == MarkdownMarks.None || trimmed.isEmpty() || trimmed == inline.text) {
                            listOf(Piece.Content(inline.text, inline.marks, literal = false))
                        } else {
                            val start = inline.text.indexOf(trimmed)
                            listOf(inline.text.take(start), trimmed, inline.text.substring(start + trimmed.length))
                                .filter { it.isNotEmpty() }
                                .map { Piece.Content(it, inline.marks, literal = false) }
                        }
                    }
                }
            }.toMutableList()

    fun trimMarks(order: List<Int>) {
        var continuing = MarkdownMarks.None
        order.forEach { index ->
            val piece = pieces[index]
            val marks = (piece as? Piece.Content)?.marks ?: MarkdownMarks.None
            if (piece !is Piece.Content || marks == MarkdownMarks.None || piece.literal || piece.text.isNotBlank()) {
                continuing = marks
                return@forEach
            }
            continuing = marks.intersect(continuing)
            pieces[index] = piece.copy(marks = continuing)
        }
    }
    trimMarks(pieces.indices.toList())
    trimMarks(pieces.indices.reversed().toList())
    return pieces
}

private data class OpenMark(
    val mark: Mark,
    val html: Boolean,
)

/** A block's text with its marks, as Tiptap's `renderNodesWithMarkBoundaries` writes it. */
private fun inline(content: List<MarkdownInline>): String {
    val pieces = pieces(content)
    val out = StringBuilder()
    val stack = mutableListOf<OpenMark>()
    var lineStart = 0

    fun close(open: OpenMark) {
        out.append(
            when (open.mark.kind) {
                MarkKind.Link -> "](${open.mark.href})"
                MarkKind.Bold -> if (open.html) "</strong>" else "**"
                MarkKind.Italic -> if (open.html) "</em>" else "*"
            },
        )
    }

    fun open(open: OpenMark) {
        when (open.mark.kind) {
            MarkKind.Link -> {
                // `![` would start an image, unless the `!` is escaped already.
                if (out.endsWith('!')) {
                    var backslashes = 0
                    while (out.length - 2 - backslashes >= 0 && out[out.length - 2 - backslashes] == '\\') backslashes++
                    if (backslashes % 2 == 0) out.insert(out.length - 1, '\\')
                }
                out.append('[')
            }

            MarkKind.Bold -> {
                out.append(if (open.html) "<strong>" else "**")
            }

            MarkKind.Italic -> {
                out.append(if (open.html) "<em>" else "*")
            }
        }
    }

    /** How many pieces from [from] on keep [mark]: the longer a mark lasts, the further out it opens. */
    fun lifetime(
        mark: Mark,
        from: Int,
    ): Int {
        var count = 0
        while (from + count < pieces.size) {
            val piece = pieces[from + count] as? Piece.Content ?: break
            if (mark !in piece.marks.toList()) break
            count++
        }
        return count
    }

    pieces.forEachIndexed { index, piece ->
        if (piece !is Piece.Content) {
            stack.asReversed().forEach(::close)
            stack.clear()
            out.append("  \n")
            lineStart = out.length
            return@forEachIndexed
        }
        val wanted = piece.marks.toList()
        val firstClosing = stack.indexOfFirst { it.mark !in wanted }
        val reopening = mutableSetOf<MarkKind>()
        if (firstClosing >= 0) {
            for (position in stack.lastIndex downTo firstClosing) {
                close(stack[position])
                if (stack[position].mark in wanted) reopening += stack[position].mark.kind
            }
            while (stack.size > firstClosing) stack.removeAt(stack.lastIndex)
        }
        wanted
            .filter { mark -> stack.none { it.mark == mark } }
            .sortedWith(compareByDescending<Mark> { lifetime(it, index) }.thenBy { it.kind.ordinal })
            .forEach { mark ->
                val opened = OpenMark(mark, html = mark.kind != MarkKind.Link && mark.kind in reopening)
                open(opened)
                stack += opened
            }
        if (piece.literal) {
            out.append(piece.text)
        } else {
            val lines = escapeText(piece.text).split('\n')
            lines.forEachIndexed { line, text ->
                if (line > 0) {
                    out.append('\n')
                    lineStart = out.length
                }
                // Markdown drops a line's leading spaces on reading anyway; written, they could make it a
                // list item, a heading or a code block.
                out.append(if (out.length == lineStart) escapeLineStart(text.trimStart(' ', '\t')) else text)
            }
        }
    }
    stack.asReversed().forEach(::close)
    return out.toString()
}

private val escaped = setOf('\\', '`', '*', '_', '[', ']', '~')

/** Tiptap's `encodeHtmlEntities` and `escapeMarkdownSyntax`. */
private fun escapeText(text: String): String =
    buildString {
        text.forEach { char ->
            when (char) {
                '&' -> append("&amp;")
                '<' -> append("&lt;")
                '>' -> append("&gt;")
                in escaped -> append('\\').append(char)
                else -> append(char)
            }
        }
    }

private val headingStart = Regex("^#{1,6}(?:[ \t]|$)")
private val bulletStart = Regex("^[-+](?:[ \t]|$)")
private val ruleLine = Regex("^[-=|: \t]*[-=][-=|: \t]*$")
private val numberStart = Regex("^(\\d{1,9})([.)](?:[ \t].*|$))")

/** Text at a line's start that would read back as a heading, a list item or a rule, with its first character escaped. */
private fun escapeLineStart(line: String): String =
    when {
        headingStart.containsMatchIn(line) || bulletStart.containsMatchIn(line) || ruleLine.matches(line) -> "\\" + line
        else -> numberStart.matchEntire(line)?.let { it.groupValues[1] + "\\" + it.groupValues[2] } ?: line
    }
