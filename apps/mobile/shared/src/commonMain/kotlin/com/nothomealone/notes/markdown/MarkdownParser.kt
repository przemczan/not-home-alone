package com.nothomealone.notes.markdown

import org.intellij.markdown.IElementType
import org.intellij.markdown.MarkdownElementTypes
import org.intellij.markdown.MarkdownTokenTypes
import org.intellij.markdown.ast.ASTNode
import org.intellij.markdown.flavours.gfm.GFMFlavourDescriptor
import org.intellij.markdown.flavours.gfm.GFMTokenTypes
import org.intellij.markdown.parser.CancellationToken
import org.intellij.markdown.parser.MarkdownParser as JetBrainsMarkdownParser

/**
 * Reads note Markdown into a [MarkdownDocument], over org.jetbrains:markdown's GitHub flavour (so tables,
 * strike and bare links are seen for what they are and kept, not taken for text). What the model knows
 * becomes blocks and marks; everything else is kept as its exact source ([MarkdownBlock.Verbatim],
 * [MarkdownInline.Literal]). Blank lines between top-level blocks become empty paragraphs as Tiptap reads
 * them, so `MarkdownWriter.write(parse(x)) == x` for text in Tiptap's form.
 */
object MarkdownParser {
    private val flavour = GFMFlavourDescriptor()

    /** The document [markdown] holds. */
    fun parse(markdown: String): MarkdownDocument {
        val source = markdown.replace("\r\n", "\n").replace('\r', '\n')
        if (source.isBlank()) return MarkdownDocument.Empty
        val text: CharSequence = source
        return try {
            val tree = JetBrainsMarkdownParser(flavour, false, CancellationToken.NonCancellable).buildMarkdownTreeFromString(text)
            MarkdownDocument(BlockReader(source).document(tree))
        } catch (failure: IllegalStateException) {
            // A note the parser can't read is still the member's text: kept whole, as its source.
            MarkdownDocument(listOf(MarkdownBlock.Verbatim(source.trimEnd('\n'))))
        } catch (failure: IndexOutOfBoundsException) {
            MarkdownDocument(listOf(MarkdownBlock.Verbatim(source.trimEnd('\n'))))
        }
    }
}

private val listTypes = setOf(MarkdownElementTypes.UNORDERED_LIST, MarkdownElementTypes.ORDERED_LIST)
private val headingLevels =
    mapOf(
        MarkdownElementTypes.ATX_1 to 1,
        MarkdownElementTypes.ATX_2 to 2,
        MarkdownElementTypes.ATX_3 to 3,
    )

/** Spacing between nodes, never content of its own. */
private fun IElementType.isSpacing(): Boolean = this == MarkdownTokenTypes.EOL || this == MarkdownTokenTypes.WHITE_SPACE

/** `&nbsp;` alone: how Tiptap writes an empty paragraph after another, or an empty nested list item. */
private const val EMPTY_BLOCK_TEXT = "&nbsp;"

private class BlockReader(
    private val source: String,
) {
    private fun text(node: ASTNode): String = source.substring(node.startOffset, node.endOffset)

    /** The top-level blocks, with Tiptap's empty paragraphs for the extra blank lines between them. */
    fun document(root: ASTNode): List<MarkdownBlock> {
        val nodes = root.children.filterNot { it.type.isSpacing() }
        val blocks = mutableListOf<MarkdownBlock>()
        var previousEnd = -1
        nodes.forEach { node ->
            val newlines = source.substring(maxOf(previousEnd, 0), node.startOffset).count { it == '\n' }
            // Tiptap reads two blank lines (four line breaks) as one empty paragraph between blocks, and
            // the break before the first block as one more.
            val empties = if (previousEnd < 0) newlines / 2 else (newlines - 2).coerceAtLeast(0) / 2
            repeat(empties) { blocks += MarkdownBlock.Paragraph(emptyList()) }
            block(node, quoteDepth = 0, out = blocks)
            previousEnd = node.endOffset
        }
        val trailing = source.substring(maxOf(previousEnd, 0)).count { it == '\n' }
        repeat(trailing / 2) { blocks += MarkdownBlock.Paragraph(emptyList()) }
        return blocks
    }

    private fun block(
        node: ASTNode,
        quoteDepth: Int,
        out: MutableList<MarkdownBlock>,
    ) {
        val type = node.type
        val level = headingLevels[type]
        when {
            type == MarkdownElementTypes.PARAGRAPH -> {
                out += MarkdownBlock.Paragraph(if (text(node).trim() == EMPTY_BLOCK_TEXT) emptyList() else inlines(node.children))
            }

            level != null -> {
                out += MarkdownBlock.Heading(level, inlines(contentOf(node, MarkdownTokenTypes.ATX_CONTENT)))
            }

            type == MarkdownElementTypes.SETEXT_1 || type == MarkdownElementTypes.SETEXT_2 -> {
                out +=
                    MarkdownBlock.Heading(
                        if (type == MarkdownElementTypes.SETEXT_1) 1 else 2,
                        inlines(contentOf(node, MarkdownTokenTypes.SETEXT_CONTENT)),
                    )
            }

            type in listTypes -> {
                val items = mutableListOf<MarkdownBlock.ListItem>()
                out += if (listItems(node, depth = 0, out = items)) items else listOf(verbatim(node, quoteDepth))
            }

            type == MarkdownElementTypes.BLOCK_QUOTE -> {
                val blocks = mutableListOf<MarkdownBlock>()
                node.children.filter { it.type != MarkdownTokenTypes.BLOCK_QUOTE && !it.type.isSpacing() }.forEach {
                    block(it, quoteDepth + 1, blocks)
                }
                out += MarkdownBlock.Quote(blocks)
            }

            else -> {
                out += verbatim(node, quoteDepth)
            }
        }
    }

    /** The children of a heading's content node, the heading's own text. */
    private fun contentOf(
        node: ASTNode,
        contentType: IElementType,
    ): List<ASTNode> =
        node.children
            .firstOrNull { it.type == contentType }
            ?.children
            .orEmpty()

    /**
     * The items of a list and of the lists nested in them, into [out]; false when an item holds more than
     * the model keeps (a second paragraph, a code block, a quote, a task box…), so the list stays verbatim.
     */
    private fun listItems(
        list: ASTNode,
        depth: Int,
        out: MutableList<MarkdownBlock.ListItem>,
    ): Boolean {
        val ordered = list.type == MarkdownElementTypes.ORDERED_LIST
        list.children.filter { it.type == MarkdownElementTypes.LIST_ITEM }.forEachIndexed { index, item ->
            val parts = item.children.filterNot { it.type.isSpacing() }
            val marker = parts.firstOrNull() ?: return false
            if (marker.type != MarkdownTokenTypes.LIST_BULLET && marker.type != MarkdownTokenTypes.LIST_NUMBER) return false
            var rest = parts.drop(1)
            val paragraph = rest.firstOrNull()?.takeIf { it.type == MarkdownElementTypes.PARAGRAPH }
            if (paragraph != null) rest = rest.drop(1)
            if (rest.any { it.type !in listTypes }) return false
            val content = if (paragraph == null || text(paragraph).trim() == EMPTY_BLOCK_TEXT) emptyList() else inlines(paragraph.children)
            val number = if (ordered && index == 0) text(marker).trim().dropLast(1).toIntOrNull() ?: 1 else 1
            out += MarkdownBlock.ListItem(ordered, depth, content, number)
            rest.forEach { nested -> if (!listItems(nested, depth + 1, out)) return false }
        }
        return true
    }

    /**
     * The node's exact source, from the start of its line, without the `>` markers of the [quoteDepth]
     * quotes around it on the lines after the first.
     */
    private fun verbatim(
        node: ASTNode,
        quoteDepth: Int,
    ): MarkdownBlock.Verbatim {
        var start = node.startOffset
        while (start > 0 && (source[start - 1] == ' ' || source[start - 1] == '\t')) start--
        // The one space after a quote's `>` belongs to the marker, not to the block.
        if (quoteDepth > 0 && start > 0 && source[start - 1] == '>' && start < node.startOffset) start++
        val lines = source.substring(start, node.endOffset).trimEnd('\n').split('\n')
        val stripped =
            lines.mapIndexed { index, line ->
                if (index == 0) line else (1..quoteDepth).fold(line) { rest, _ -> rest.replaceFirst(quotePrefix, "") }
            }
        return MarkdownBlock.Verbatim(stripped.joinToString("\n"))
    }

    private fun inlines(nodes: List<ASTNode>): List<MarkdownInline> = InlineReader(source).read(nodes)
}

private val quotePrefix = Regex("^ {0,3}> ?")

/** The inline types kept as their source: code, strike, images, bare and reference links and the like. */
private val literalTypes =
    setOf(
        MarkdownElementTypes.CODE_SPAN,
        MarkdownElementTypes.IMAGE,
        MarkdownElementTypes.AUTOLINK,
        MarkdownElementTypes.FULL_REFERENCE_LINK,
        MarkdownElementTypes.SHORT_REFERENCE_LINK,
    )

/** The HTML tags Tiptap writes for a bold or an italic it opens again across another mark's end. */
private val htmlMarks = mapOf("<strong>" to "</strong>", "<em>" to "</em>")

private class InlineReader(
    private val source: String,
) {
    private val out = mutableListOf<MarkdownInline>()

    private fun text(node: ASTNode): String = source.substring(node.startOffset, node.endOffset)

    fun read(nodes: List<ASTNode>): List<MarkdownInline> {
        walk(nodes, MarkdownMarks.None)
        // Spacing around the content, such as after a heading's `#`, isn't text, as a line's end isn't.
        val first = out.firstOrNull()
        if (first is MarkdownInline.Text) {
            val trimmed = first.text.trimStart(' ', '\t', '\n')
            out.removeAt(0)
            if (trimmed.isNotEmpty()) out.add(0, first.copy(text = trimmed))
        }
        val last = out.lastOrNull()
        if (last is MarkdownInline.Text) {
            val trimmed = last.text.trimEnd(' ', '\t', '\n')
            out.removeAt(out.lastIndex)
            if (trimmed.isNotEmpty()) out += last.copy(text = trimmed)
        }
        return out.toList()
    }

    private fun walk(
        nodes: List<ASTNode>,
        marks: MarkdownMarks,
    ) {
        var index = 0
        // After a line break, a line's indentation and its quote markers are not text.
        var lineStart = false
        while (index < nodes.size) {
            val node = nodes[index]
            val type = node.type
            if (lineStart && (type == MarkdownTokenTypes.WHITE_SPACE || type == MarkdownTokenTypes.BLOCK_QUOTE)) {
                index++
                continue
            }
            lineStart = false
            when {
                type == MarkdownTokenTypes.HARD_LINE_BREAK -> {
                    trimTrailingSpaces()
                    out += MarkdownInline.HardBreak
                    // The break's own line end follows it.
                    if (nodes.getOrNull(index + 1)?.type == MarkdownTokenTypes.EOL) index++
                    lineStart = true
                }

                type == MarkdownTokenTypes.EOL -> {
                    trimTrailingSpaces()
                    addText("\n", marks)
                    lineStart = true
                }

                type == MarkdownElementTypes.STRONG -> {
                    walk(node.children.drop(2).dropLast(2), marks.copy(bold = true))
                }

                type == MarkdownElementTypes.EMPH -> {
                    walk(node.children.drop(1).dropLast(1), marks.copy(italic = true))
                }

                type == MarkdownElementTypes.INLINE_LINK -> {
                    link(node, marks)
                }

                type == MarkdownTokenTypes.HTML_TAG -> {
                    val closing = htmlMarks[text(node).lowercase()]
                    val end = closing?.let { tag -> (index + 1 until nodes.size).firstOrNull { text(nodes[it]).lowercase() == tag } }
                    if (end == null) {
                        out += MarkdownInline.Literal(text(node), marks)
                    } else {
                        val inner = if (closing == "</em>") marks.copy(italic = true) else marks.copy(bold = true)
                        walk(nodes.subList(index + 1, end), inner)
                        index = end
                    }
                }

                type in literalTypes || type == GFMTokenTypes.GFM_AUTOLINK || node.children.isNotEmpty() -> {
                    out +=
                        MarkdownInline.Literal(text(node), marks)
                }

                else -> {
                    leaf(text(node), marks)
                }
            }
            index++
        }
    }

    /** `[text](address)`, kept as its source when it has a title, which the model doesn't hold. */
    private fun link(
        node: ASTNode,
        marks: MarkdownMarks,
    ) {
        val label = node.children.firstOrNull { it.type == MarkdownElementTypes.LINK_TEXT }
        val destination = node.children.firstOrNull { it.type == MarkdownElementTypes.LINK_DESTINATION }
        if (label == null || node.children.any { it.type == MarkdownElementTypes.LINK_TITLE }) {
            out += MarkdownInline.Literal(text(node), marks)
            return
        }
        val href = destination?.let(::text).orEmpty()
        val inner = label.children.filterNot { it.type == MarkdownTokenTypes.LBRACKET || it.type == MarkdownTokenTypes.RBRACKET }
        walk(inner, marks.copy(link = href))
    }

    /** Text with its backslash escapes and entities read; an entity the reader doesn't know stays as it is. */
    private fun leaf(
        raw: String,
        marks: MarkdownMarks,
    ) {
        val text = StringBuilder()
        var index = 0
        while (index < raw.length) {
            val char = raw[index]
            if (char == '\\' && index + 1 < raw.length && raw[index + 1].isAsciiPunctuation()) {
                text.append(raw[index + 1])
                index += 2
                continue
            }
            if (char == '&') {
                val entity = entityPattern.matchAt(raw, index)
                if (entity != null) {
                    val decoded = decodeEntity(entity.value)
                    if (decoded != null) {
                        text.append(decoded)
                    } else {
                        addText(text.toString(), marks)
                        text.clear()
                        out += MarkdownInline.Literal(entity.value, marks)
                    }
                    index += entity.value.length
                    continue
                }
            }
            text.append(char)
            index++
        }
        addText(text.toString(), marks)
    }

    private fun addText(
        text: String,
        marks: MarkdownMarks,
    ) {
        if (text.isEmpty()) return
        val last = out.lastOrNull()
        if (last is MarkdownInline.Text && last.marks == marks) {
            out[out.lastIndex] = last.copy(text = last.text + text)
        } else {
            out += MarkdownInline.Text(text, marks)
        }
    }

    /** Spaces before a line break end the line, not the text. */
    private fun trimTrailingSpaces() {
        val last = out.lastOrNull() as? MarkdownInline.Text ?: return
        val trimmed = last.text.trimEnd(' ', '\t')
        if (trimmed.isEmpty()) out.removeAt(out.lastIndex) else out[out.lastIndex] = last.copy(text = trimmed)
    }
}

private val entityPattern = Regex("&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});")
private val namedEntities = mapOf("amp" to "&", "lt" to "<", "gt" to ">", "quot" to "\"", "apos" to "'", "nbsp" to " ")

/** The text an entity stands for, or null for a named one the reader doesn't know. */
private fun decodeEntity(entity: String): String? {
    val body = entity.substring(1, entity.length - 1)
    if (!body.startsWith("#")) return namedEntities[body]
    val code =
        if (body.length > 1 && (body[1] == 'x' || body[1] == 'X')) body.substring(2).toIntOrNull(16) else body.substring(1).toIntOrNull()
    if (code == null || code == 0 || code > 0x10FFFF || code in 0xD800..0xDFFF) return "�"
    return codePointToString(code)
}

private fun codePointToString(code: Int): String {
    if (code < 0x10000) return code.toChar().toString()
    val offset = code - 0x10000
    return charArrayOf((0xD800 + (offset shr 10)).toChar(), (0xDC00 + (offset and 0x3FF)).toChar()).concatToString()
}

private fun Char.isAsciiPunctuation(): Boolean = this in '!'..'/' || this in ':'..'@' || this in '['..'`' || this in '{'..'~'
