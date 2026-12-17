package com.nothomealone.notes.ui.editor

/**
 * The marks text typed at [start] (replacing up to [end]) takes, as ProseMirror gives them: bold and italic
 * from the character before, or after at a line's start; a link only inside it, as typing at a link's end
 * goes on as plain text; and a literal only inside it. Text replacing text, such as a word the keyboard
 * corrects, keeps the marks of the first character it replaces.
 */
internal fun EditorDocument.inheritedMarks(
    start: Int,
    end: Int = start,
): CharMarks {
    if (end > start && text[start] != '\n') return marks[start]
    val before = if (start > 0 && text[start - 1] != '\n') marks[start - 1] else null
    val after = if (end < text.length && text[end] != '\n') marks[end] else null
    val base = before ?: after ?: CharMarks.None
    return CharMarks(
        bold = base.bold,
        italic = base.italic,
        link = before?.link?.takeIf { it == after?.link },
        literal = before?.literal == true && after?.literal == true,
    )
}

/**
 * The document with [start] until [end] replaced by [insert]. Inserted characters take [typing]'s bold and
 * italic when given (a format toggled at the cursor), else the [inheritedMarks]. The lines the replaced
 * range spans merge into the first one, which keeps its style; each `\n` inserted starts a block like it
 * (a new list item in a list), but a heading split at its end goes on as a paragraph, and a verbatim
 * block just gets another line.
 */
internal fun EditorDocument.replace(
    start: Int,
    end: Int,
    insert: String,
    typing: CharMarks? = null,
): EditorDocument {
    val inherited = inheritedMarks(start, end)
    val inserted = if (typing == null) inherited else inherited.copy(bold = typing.bold, italic = typing.italic)
    val firstLine = lineOf(start)
    val lastLine = lineOf(end)
    val base = lines[firstLine]
    val atEnd = end == lineEnd(lastLine)
    val newLine =
        when (val style = base.style) {
            LineStyle.Verbatim -> base.copy(join = LineJoin.SoftBreak)
            is LineStyle.Heading -> EditorLine(if (atEnd) LineStyle.Paragraph else style, base.quoted)
            is LineStyle.ListItem -> EditorLine(style.copy(number = 1), base.quoted)
            LineStyle.Paragraph -> EditorLine(LineStyle.Paragraph, base.quoted)
        }
    val newText = text.substring(0, start) + insert + text.substring(end)
    val newMarks = marks.subList(0, start) + insert.map { if (it == '\n') CharMarks.None else inserted } + marks.subList(end, marks.size)
    val newLines =
        lines.subList(0, firstLine) + base + List(insert.count { it == '\n' }) { newLine } + lines.subList(lastLine + 1, lines.size)
    return EditorDocument(newText, newMarks, newLines).normalised()
}

/** The lines that go on with a block take its style, and the first line always starts one. */
internal fun EditorDocument.normalised(): EditorDocument {
    var changed = false
    val fixed = lines.toMutableList()
    fixed.indices.forEach { index ->
        val line = fixed[index]
        val wanted =
            when {
                index == 0 && line.join != LineJoin.NewBlock -> line.copy(join = LineJoin.NewBlock)
                index > 0 && line.join != LineJoin.NewBlock -> line.copy(style = fixed[index - 1].style, quoted = fixed[index - 1].quoted)
                else -> line
            }
        if (wanted != line) {
            fixed[index] = wanted
            changed = true
        }
    }
    return if (changed) copy(lines = fixed) else this
}

/** The document with every line of the block starting at [first] changed by [change]. */
private fun EditorDocument.withBlock(
    first: Int,
    change: (EditorLine) -> EditorLine,
): EditorDocument {
    val range = blockOf(first)
    return copy(lines = lines.mapIndexed { index, line -> if (index in range) change(line).copy(join = line.join) else line })
}

/** The first line of each block the selection from [start] to [end] touches; a selection ending at a line's start leaves that line out. */
internal fun EditorDocument.selectedBlocks(
    start: Int,
    end: Int,
): List<Int> {
    val first = lineOf(start)
    var last = lineOf(end)
    if (end > start && last > first && end == lineStart(last)) last--
    return (first..last).map { blockOf(it).first }.distinct()
}

/** The characters from [start] to [end] that carry marks: not line ends and not verbatim text. */
private fun EditorDocument.markable(
    start: Int,
    end: Int,
): List<Int> = (start until end).filter { text[it] != '\n' && lines[lineOf(it)].style != LineStyle.Verbatim }

/** Whether every markable character from [start] to [end] matches [test], with at least one of them. */
internal fun EditorDocument.allMarked(
    start: Int,
    end: Int,
    test: (CharMarks) -> Boolean,
): Boolean {
    val characters = markable(start, end)
    return characters.isNotEmpty() && characters.all { test(marks[it]) }
}

/** The document with [change] made to the marks of every markable character from [start] to [end]. */
internal fun EditorDocument.withMarks(
    start: Int,
    end: Int,
    change: (CharMarks) -> CharMarks,
): EditorDocument {
    val characters = markable(start, end).toSet()
    if (characters.isEmpty()) return this
    return copy(marks = marks.mapIndexed { index, marks -> if (index in characters) change(marks) else marks })
}

/** Bold on the selection, or off when it is all bold already. */
internal fun EditorDocument.toggleBold(
    start: Int,
    end: Int,
): EditorDocument {
    val on = !allMarked(start, end) { it.bold }
    return withMarks(start, end) { it.copy(bold = on) }
}

/** Italic on the selection, or off when it is all italic already. */
internal fun EditorDocument.toggleItalic(
    start: Int,
    end: Int,
): EditorDocument {
    val on = !allMarked(start, end) { it.italic }
    return withMarks(start, end) { it.copy(italic = on) }
}

/** Whether every block the selection touches matches [test]. */
internal fun EditorDocument.allBlocks(
    start: Int,
    end: Int,
    test: (EditorLine) -> Boolean,
): Boolean = selectedBlocks(start, end).all { test(lines[it]) }

/** The selected blocks as headings of [level], or back to paragraphs when they all are already. Verbatim blocks stay. */
internal fun EditorDocument.toggleHeading(
    start: Int,
    end: Int,
    level: Int = 2,
): EditorDocument {
    val wanted = LineStyle.Heading(level)
    val off = allBlocks(start, end) { it.style == wanted }
    return selectedBlocks(start, end).fold(this) { document, first ->
        if (document.lines[first].style == LineStyle.Verbatim) {
            document
        } else {
            document.withBlock(first) { it.copy(style = if (off) LineStyle.Paragraph else wanted) }
        }
    }
}

/**
 * The selected blocks as items of a numbered ([ordered]) or bulleted list, keeping an item's depth, or back
 * to paragraphs when they all are such items already. Verbatim blocks stay.
 */
internal fun EditorDocument.toggleList(
    start: Int,
    end: Int,
    ordered: Boolean,
): EditorDocument {
    val off = allBlocks(start, end) { (it.style as? LineStyle.ListItem)?.ordered == ordered }
    return selectedBlocks(start, end).fold(this) { document, first ->
        val style = document.lines[first].style
        when {
            style == LineStyle.Verbatim -> {
                document
            }

            off -> {
                document.withBlock(first) { it.copy(style = LineStyle.Paragraph) }
            }

            else -> {
                val depth = (style as? LineStyle.ListItem)?.depth ?: 0
                document.withBlock(first) { it.copy(style = LineStyle.ListItem(ordered, depth)) }
            }
        }
    }
}

/** The selected blocks quoted, or unquoted when they all are already. */
internal fun EditorDocument.toggleQuote(
    start: Int,
    end: Int,
): EditorDocument {
    val off = allBlocks(start, end) { it.quoted }
    return selectedBlocks(start, end).fold(this) { document, first -> document.withBlock(first) { it.copy(quoted = !off) } }
}

/**
 * The block at [line] without the format Backspace at its start removes: a list item or a heading becomes
 * a paragraph, then a quote ends; null when it has none, so Backspace joins the lines as usual.
 */
internal fun EditorDocument.liftBlock(line: Int): EditorDocument? {
    val current = lines[line]
    if (current.join != LineJoin.NewBlock || current.style == LineStyle.Verbatim) return null
    return when {
        current.style != LineStyle.Paragraph -> withBlock(line) { it.copy(style = LineStyle.Paragraph) }
        current.quoted -> withBlock(line) { it.copy(quoted = false) }
        else -> null
    }
}

/**
 * The empty block at [line] as Enter leaves it: an empty list item moves out one level, or out of the
 * list; an empty quoted paragraph leaves the quote; an empty last line of a verbatim block becomes a
 * paragraph, so text typed after a code block or a table is text again. Null when Enter should start a new
 * block as usual.
 */
internal fun EditorDocument.leaveEmptyBlock(line: Int): EditorDocument? {
    val current = lines[line]
    if (lineStart(line) != lineEnd(line)) return null
    if (line + 1 < lines.size && lines[line + 1].join != LineJoin.NewBlock) return null
    if (current.style == LineStyle.Verbatim && current.join != LineJoin.NewBlock) {
        return copy(lines = lines.mapIndexed { index, it -> if (index == line) EditorLine(LineStyle.Paragraph, it.quoted) else it })
    }
    if (current.join != LineJoin.NewBlock) return null
    val style = current.style
    return when {
        style is LineStyle.ListItem && style.depth > 0 -> withBlock(line) { it.copy(style = style.copy(depth = style.depth - 1)) }
        style is LineStyle.ListItem -> withBlock(line) { it.copy(style = LineStyle.Paragraph) }
        style == LineStyle.Paragraph && current.quoted -> withBlock(line) { it.copy(quoted = false) }
        else -> null
    }
}

/** The span around [offset] on its line whose characters link to the same address, or null outside a link. */
internal fun EditorDocument.linkRange(offset: Int): IntRange? {
    val line = lineOf(offset)
    val lineStart = lineStart(line)
    val lineEnd = lineEnd(line)
    val href =
        marks.getOrNull(offset)?.link?.takeIf { offset < lineEnd && it == marks.getOrNull(offset - 1)?.link && offset > lineStart }
            ?: return null
    var first = offset
    while (first > lineStart && marks[first - 1].link == href) first--
    var last = offset
    while (last + 1 < lineEnd && marks[last + 1].link == href) last++
    return first..last
}

/** The address of the link the selection is in: one link over the whole selection, or around the cursor. */
internal fun EditorDocument.linkAt(
    start: Int,
    end: Int,
): String? {
    if (start == end) return linkRange(start)?.let { marks[it.first].link }
    val href = marks.getOrNull(markable(start, end).firstOrNull() ?: return null)?.link ?: return null
    return href.takeIf { allMarked(start, end) { it.link == href } }
}
