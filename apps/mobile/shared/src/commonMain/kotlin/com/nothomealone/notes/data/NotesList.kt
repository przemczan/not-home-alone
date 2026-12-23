package com.nothomealone.notes.data

import com.nothomealone.text.isFoundBy

/** Marks at a line's start: headings, quotes, list bullets and numbers, task boxes. */
private val LINE_MARKS = Regex("""^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)*""")
private val LINK = Regex("""!?\[([^\]]*)\]\([^)]*\)""")
private val EMPHASIS = Regex("""(\*\*|\*|~~|`)(\S(?:.*?\S)?)\1""")

// Underscores inside a word, as in snake_case, aren't emphasis in Markdown.
private val UNDERSCORE_EMPHASIS = Regex("""(?<!\w)(__|_)(\S(?:.*?\S)?)\1(?!\w)""")

/**
 * A note's Markdown as plain text, as the web's plain-preview.ts: the syntax dropped (headings, bullets,
 * emphasis, link addresses) and the lines joined, as the list's rows show it.
 */
fun plainPreview(markdown: String): String =
    markdown
        .split("\n")
        .map { line ->
            line
                .replace(LINE_MARKS, "")
                .replace(LINK, "$1")
                .replace(EMPHASIS, "$2")
                .replace(UNDERSCORE_EMPHASIS, "$2")
                .trim()
        }.filter { it.isNotEmpty() }
        .joinToString(" ")

/**
 * The loaded notes whose title or plain preview holds [query], whatever the case; all of them for a blank
 * query. The server has no notes search, so search looks only through what the screen loaded.
 */
fun searchNotes(
    notes: List<NoteSummary>,
    query: String,
): List<NoteSummary> {
    val words = query.trim()
    if (words.isEmpty()) return notes
    return notes.filter { note ->
        note.title.isFoundBy(words) || plainPreview(note.preview).isFoundBy(words)
    }
}
