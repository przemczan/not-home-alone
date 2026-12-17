package com.nothomealone.notes.markdown

/**
 * A note's text as the blocks the note editor knows: what the web's Tiptap editor stores
 * (design-system 0012), and [MarkdownBlock.Verbatim] for anything else, kept as its exact source.
 * [MarkdownParser] reads it from Markdown and [MarkdownWriter] writes it back in Tiptap's form.
 */
data class MarkdownDocument(
    val blocks: List<MarkdownBlock>,
) {
    companion object {
        /** No text at all. */
        val Empty: MarkdownDocument = MarkdownDocument(emptyList())
    }
}

/** A block of a [MarkdownDocument]. */
sealed interface MarkdownBlock {
    /** A paragraph; an empty one is a blank line the member left. */
    data class Paragraph(
        val content: List<MarkdownInline>,
    ) : MarkdownBlock

    /** A heading of [level] 1 to 3, the levels the web makes. */
    data class Heading(
        val level: Int,
        val content: List<MarkdownInline>,
    ) : MarkdownBlock {
        init {
            require(level in 1..3) { "A heading's level is 1 to 3, not $level" }
        }
    }

    /**
     * An item of a bulleted or an [ordered] list, [depth] levels deep (0 at the top). Consecutive items make
     * the lists, so a list needs no block of its own; an item one level deeper than the one before is nested
     * in it. [number] counts only on the first item of an ordered list: the number the list starts at.
     */
    data class ListItem(
        val ordered: Boolean,
        val depth: Int,
        val content: List<MarkdownInline>,
        val number: Int = 1,
    ) : MarkdownBlock

    /** A quote and the blocks in it. */
    data class Quote(
        val blocks: List<MarkdownBlock>,
    ) : MarkdownBlock

    /**
     * Markdown the editor doesn't make, such as a code block, a table, a rule, raw HTML or a list holding
     * more than a line per item: shown and edited as plain text and written back as it is, so a note from
     * elsewhere never loses any of it.
     */
    data class Verbatim(
        val source: String,
    ) : MarkdownBlock
}

/** The marks on a run of text: bold, italic and a link's address. */
data class MarkdownMarks(
    val bold: Boolean = false,
    val italic: Boolean = false,
    val link: String? = null,
) {
    companion object {
        /** Plain text. */
        val None: MarkdownMarks = MarkdownMarks()
    }
}

/** A run of a block's text. */
sealed interface MarkdownInline {
    /** Text as the member reads it, unescaped; a `\n` in it is a soft line break, kept as the web keeps it. */
    data class Text(
        val text: String,
        val marks: MarkdownMarks = MarkdownMarks.None,
    ) : MarkdownInline

    /** A hard line break inside a block (Shift+Enter on the web). */
    data object HardBreak : MarkdownInline

    /**
     * Inline Markdown the editor doesn't make, such as `code`, ~~strike~~ or an image: shown as its source and
     * written back unescaped, as it is.
     */
    data class Literal(
        val source: String,
        val marks: MarkdownMarks = MarkdownMarks.None,
    ) : MarkdownInline
}
