package com.nothomealone.notes.ui.editor

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import com.nothomealone.notes.markdown.MarkdownParser
import com.nothomealone.notes.markdown.MarkdownWriter
import com.nothomealone.notes.markdown.isAllowedLinkAddress
import com.nothomealone.notes.markdown.normaliseLinkAddress

/** The formats at the editor's selection, for the toolbar's buttons. */
private data class SelectionFormats(
    val bold: Boolean,
    val italic: Boolean,
    val heading: Boolean,
    val bulletedList: Boolean,
    val numberedList: Boolean,
    val quote: Boolean,
    val link: String?,
)

/**
 * The state of a [NoteEditor]: the note's text, its selection and its undo history, and the formatting the
 * [formatTools] read and change. Made with [rememberNoteEditorState]; [setMarkdown] replaces the text.
 */
@Stable
class NoteEditorState internal constructor(
    initialMarkdown: String,
) {
    private var source by mutableStateOf(initialMarkdown)

    /** Whether the text is still exactly [source]: nothing edited since it was set. */
    private var pristine by mutableStateOf(true)

    internal var document by mutableStateOf(read(initialMarkdown))
        private set

    internal var selection by mutableStateOf(TextRange(document.text.length))
        private set

    private var composition by mutableStateOf<TextRange?>(null)

    /** Bold and italic toggled at a cursor with no selection, for the next characters typed there. */
    private var typingMarks by mutableStateOf<CharMarks?>(null)

    private val history = EditHistory()

    /** Bumped when [history] changes, so [canUndo] and [canRedo] are read again. */
    private var historyVersion by mutableIntStateOf(0)

    /** Told the new Markdown after each edit by the member; [NoteEditor] sets it to its `onChange`. */
    internal var onEdit: ((String) -> Unit)? = null

    private val written by derivedStateOf { MarkdownWriter.write(document.toMarkdown()) }

    /** The text as Markdown: exactly the markdown last given to setMarkdown/remember while the member hasn't edited since; otherwise MarkdownWriter's output. */
    val markdown: String get() = if (pristine) source else written

    /** Replaces the whole content (a reload, a discard, a restore); clears undo history. */
    fun setMarkdown(markdown: String) {
        source = markdown
        pristine = true
        document = read(markdown)
        selection = TextRange(selection.start.coerceAtMost(document.text.length), selection.end.coerceAtMost(document.text.length))
        composition = null
        typingMarks = null
        history.clear()
        historyVersion++
    }

    /** The text field's value: the document's text, the selection and the keyboard's composing word. */
    internal val value: TextFieldValue get() = TextFieldValue(document.text, selection, composition)

    private val formats by derivedStateOf {
        val document = document
        val start = selection.min
        val end = selection.max
        val cursorMarks = if (start == end) typingMarks ?: document.inheritedMarks(start) else null
        SelectionFormats(
            bold = cursorMarks?.bold ?: document.allMarked(start, end) { it.bold },
            italic = cursorMarks?.italic ?: document.allMarked(start, end) { it.italic },
            heading = document.allBlocks(start, end) { it.style == LineStyle.Heading(TOOLBAR_HEADING_LEVEL) },
            bulletedList = document.allBlocks(start, end) { (it.style as? LineStyle.ListItem)?.ordered == false },
            numberedList = document.allBlocks(start, end) { (it.style as? LineStyle.ListItem)?.ordered == true },
            quote = document.allBlocks(start, end) { it.quoted },
            link = document.linkAt(start, end),
        )
    }

    /** Whether the selection is bold, or what typed at the cursor would be. */
    val isBold: Boolean get() = formats.bold

    /** Whether the selection is italic, or what typed at the cursor would be. */
    val isItalic: Boolean get() = formats.italic

    /** Whether every block of the selection is a heading of the toolbar's level, 2. */
    val isHeading: Boolean get() = formats.heading

    /** Whether every block of the selection is a bulleted list item. */
    val isBulletedList: Boolean get() = formats.bulletedList

    /** Whether every block of the selection is a numbered list item. */
    val isNumberedList: Boolean get() = formats.numberedList

    /** Whether every block of the selection is quoted. */
    val isQuote: Boolean get() = formats.quote

    /** The address of the link the selection is in, or null outside a link. */
    val link: String? get() = formats.link

    val canUndo: Boolean get() = historyVersion.let { history.canUndo }

    val canRedo: Boolean get() = historyVersion.let { history.canRedo }

    /** Bold on or off over the selection; with only a cursor, for what is typed next. */
    fun toggleBold() {
        if (selection.collapsed) {
            val marks = typingMarks ?: document.inheritedMarks(selection.start)
            typingMarks = marks.copy(bold = !marks.bold)
        } else {
            edit(document.toggleBold(selection.min, selection.max))
        }
    }

    /** Italic on or off over the selection; with only a cursor, for what is typed next. */
    fun toggleItalic() {
        if (selection.collapsed) {
            val marks = typingMarks ?: document.inheritedMarks(selection.start)
            typingMarks = marks.copy(italic = !marks.italic)
        } else {
            edit(document.toggleItalic(selection.min, selection.max))
        }
    }

    /** The selected blocks as headings (level 2, as the web's Heading), or back to paragraphs. */
    fun toggleHeading() = edit(document.toggleHeading(selection.min, selection.max, TOOLBAR_HEADING_LEVEL))

    /** The selected blocks as a bulleted list, or back to paragraphs. */
    fun toggleBulletedList() = edit(document.toggleList(selection.min, selection.max, ordered = false))

    /** The selected blocks as a numbered list, or back to paragraphs. */
    fun toggleNumberedList() = edit(document.toggleList(selection.min, selection.max, ordered = true))

    /** The selected blocks quoted, or unquoted. */
    fun toggleQuote() = edit(document.toggleQuote(selection.min, selection.max))

    /**
     * Links the selection, or the link the cursor is in, to [address] once normalised (`example.com`
     * becomes `https://example.com`); with only a cursor outside a link, inserts the address as the link's
     * text. A [text] other than the one there takes its place. False, changing nothing, for an address a link may
     * not have ([isAllowedLinkAddress]).
     */
    fun setLink(
        address: String,
        text: String = linkText,
    ): Boolean {
        val href = normaliseLinkAddress(address)
        if (!isAllowedLinkAddress(href)) return false
        val start = selection.min
        val end = selection.max
        val range = if (start == end) document.linkRange(start) else start until end
        if (range != null && (text.isBlank() || text == linkText)) {
            edit(document.withMarks(range.first, range.last + 1) { it.copy(link = href) })
        } else {
            val shown = text.trim().ifEmpty { href }
            val from = range?.first ?: start
            val inserted =
                document
                    .replace(from, range?.let { it.last + 1 } ?: end, shown)
                    .withMarks(from, from + shown.length) { CharMarks(link = href) }
            edit(inserted, TextRange(from + shown.length))
        }
        return true
    }

    /** What [setLink] links: the selected text, or the whole link the cursor is in; empty for a cursor outside one. */
    val linkText: String
        get() {
            val range = if (selection.collapsed) document.linkRange(selection.start) else selection.min until selection.max
            return range?.let { document.text.substring(it) }.orEmpty()
        }

    /** Takes the link off the selection, or off the whole link the cursor is in. */
    fun removeLink() {
        val range = if (selection.collapsed) document.linkRange(selection.start) ?: return else selection.min until selection.max
        edit(document.withMarks(range.first, range.last + 1) { it.copy(link = null) })
    }

    fun undo() {
        restore(history.undo(snapshot()) ?: return)
    }

    fun redo() {
        restore(history.redo(snapshot()) ?: return)
    }

    /** Moves the selection, as the member's finger does. */
    internal fun select(selection: TextRange) {
        onValueChange(value.copy(selection = selection, composition = null))
    }

    /** Takes in what the text field did: a moved selection, or an edit by the member. */
    internal fun onValueChange(new: TextFieldValue) {
        val old = document.text
        if (new.text == old) {
            if (new.selection != selection) {
                typingMarks = null
                history.breakGroup()
            }
            selection = new.selection
            composition = new.composition
            return
        }
        val change = TextChange.between(old, new.text, new.selection)
        val cursor = selection.takeIf { it.collapsed }?.start
        // Enter on an empty list item or quoted line leaves the list or the quote, as on the web.
        if (change.inserted == "\n" && change.start == change.end && cursor == change.start) {
            document.leaveEmptyBlock(document.lineOf(change.start))?.let { left ->
                composition = null
                edit(left, selection)
                return
            }
        }
        // Backspace at the start of a list item, a heading or a quote takes its format off first.
        if (change.inserted.isEmpty() && change.end == change.start + 1 && old[change.start] == '\n' && cursor == change.end) {
            document.liftBlock(document.lineOf(change.end))?.let { lifted ->
                composition = null
                edit(lifted, selection)
                return
            }
        }
        val removed = old.substring(change.start, change.end)
        val kind =
            when {
                change.inserted.isNotEmpty() && removed.isEmpty() && '\n' !in change.inserted -> EditKind.Typing
                change.inserted.isEmpty() && '\n' !in removed -> EditKind.Deleting
                else -> EditKind.Other
            }
        val startsWord =
            kind == EditKind.Typing && change.inserted.first().isWhitespace() && change.start > 0 && !old[change.start - 1].isWhitespace()
        val edited = document.replace(change.start, change.end, change.inserted, typingMarks)
        typingMarks = null
        commit(
            edited,
            new.selection,
            new.composition,
            kind,
            cursorBefore = if (kind == EditKind.Deleting) change.end else change.start,
            cursorAfter = change.start + change.inserted.length,
            startsWord = startsWord,
        )
    }

    /** A format change or a link: a step of its own in the history. */
    private fun edit(
        edited: EditorDocument,
        newSelection: TextRange = selection,
    ) {
        if (edited == document && newSelection == selection) return
        commit(edited, newSelection, null, EditKind.Other, selection.start, newSelection.start, startsWord = false)
    }

    private fun commit(
        edited: EditorDocument,
        newSelection: TextRange,
        newComposition: TextRange?,
        kind: EditKind,
        cursorBefore: Int,
        cursorAfter: Int,
        startsWord: Boolean,
    ) {
        history.record(snapshot(), kind, cursorBefore, cursorAfter, startsWord)
        historyVersion++
        document = edited
        selection = newSelection.coercedIn(edited.text.length)
        composition = newComposition
        pristine = false
        onEdit?.invoke(markdown)
    }

    private fun snapshot(): EditorSnapshot = EditorSnapshot(document, selection, pristine)

    private fun restore(snapshot: EditorSnapshot) {
        historyVersion++
        document = snapshot.document
        selection = snapshot.selection.coercedIn(snapshot.document.text.length)
        pristine = snapshot.pristine
        composition = null
        typingMarks = null
        onEdit?.invoke(markdown)
    }
}

/** The heading level the toolbar's Heading makes and shows, the web's Heading (H2). */
private const val TOOLBAR_HEADING_LEVEL = 2

private fun read(markdown: String): EditorDocument = EditorDocument.from(MarkdownParser.parse(markdown))

private fun TextRange.coercedIn(length: Int): TextRange = TextRange(start.coerceIn(0, length), end.coerceIn(0, length))

/** An edit as a change of the old text: [start] until [end] replaced by [inserted]. */
internal data class TextChange(
    val start: Int,
    val end: Int,
    val inserted: String,
) {
    companion object {
        /**
         * The smallest change that turns [old] into [new]. Where a repeated character makes it ambiguous,
         * the new [selection] decides: text typed ends at the cursor.
         */
        fun between(
            old: String,
            new: String,
            selection: TextRange,
        ): TextChange {
            val grown = new.length - old.length
            val cursor = selection.start
            if (grown > 0 && selection.collapsed && cursor >= grown && cursor <= new.length) {
                val start = cursor - grown
                if (old.regionMatches(0, new, 0, start) && old.regionMatches(start, new, cursor, old.length - start)) {
                    return TextChange(start, start, new.substring(start, cursor))
                }
            }
            var prefix = 0
            val shorter = minOf(old.length, new.length)
            while (prefix < shorter && old[prefix] == new[prefix]) prefix++
            prefix = minOf(prefix, selection.min)
            var suffix = 0
            while (suffix < shorter - prefix && old[old.length - 1 - suffix] == new[new.length - 1 - suffix]) suffix++
            return TextChange(prefix, old.length - suffix, new.substring(prefix, new.length - suffix))
        }
    }
}

/** A [NoteEditorState] starting from [initialMarkdown], kept across recompositions. */
@Composable
fun rememberNoteEditorState(initialMarkdown: String): NoteEditorState = remember { NoteEditorState(initialMarkdown) }
