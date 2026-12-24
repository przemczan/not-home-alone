package com.nothomealone.chat.ui.search

import com.nothomealone.text.wordStartRanges

/** The part of a message a result shows, and the letters of it to mark. */
data class MessageExcerpt(
    val text: String,
    val marks: List<IntRange>,
)

/** [text] on one line, from shortly before the first word [query] found, so that word shows however long the message. */
fun excerptOf(
    text: String,
    query: String,
): MessageExcerpt {
    val line = text.replace('\n', ' ').trim()
    val first = wordStartRanges(line, query).firstOrNull()?.first ?: 0
    if (first <= LETTERS_BEFORE) return MessageExcerpt(line, wordStartRanges(line, query))
    val start = line.indexOf(' ', first - LETTERS_BEFORE) + 1
    val cut = "…" + line.substring(if (start in 1..first) start else first)
    return MessageExcerpt(cut, wordStartRanges(cut, query))
}

/** How many letters show at most before the first word found. */
private const val LETTERS_BEFORE = 16
