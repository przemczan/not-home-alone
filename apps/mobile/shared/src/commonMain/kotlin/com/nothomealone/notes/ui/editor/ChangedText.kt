package com.nothomealone.notes.ui.editor

private val SENTENCE_END = Regex("""(?<=[.!?…])[ \t]+|\n""")

/**
 * The sentences and lines of [text] that [other] doesn't have in the same order, as ranges of [text]: what differs
 * between two versions of a note, marked where the member reads one of them.
 */
internal fun changedRanges(
    text: String,
    other: String,
): List<IntRange> {
    val parts = sentencesOf(text)
    val same = commonParts(parts.map { text.substring(it) }, sentencesOf(other).map { other.substring(it) })
    return parts.filterIndexed { index, _ -> index !in same }
}

/** The lines of [markdown] that hold something [other] doesn't; all of it where [other] only has more. */
internal fun changedLines(
    markdown: String,
    other: String,
): String {
    val lines = markdown.split("\n")
    val same = commonParts(lines, other.split("\n"))
    return lines
        .filterIndexed { index, line -> index !in same && line.isNotBlank() }
        .joinToString("\n\n")
        .ifEmpty { markdown }
}

private fun sentencesOf(text: String): List<IntRange> {
    var start = 0
    val ranges = mutableListOf<IntRange>()
    SENTENCE_END.findAll(text).forEach { end ->
        ranges += start until end.range.first
        start = end.range.last + 1
    }
    ranges += start until text.length
    return ranges.filterNot { it.isEmpty() || text.substring(it).isBlank() }
}

/** The places in [parts] of the longest run of them [others] has in the same order. */
private fun commonParts(
    parts: List<String>,
    others: List<String>,
): Set<Int> {
    // Two versions mostly start and end alike, and comparing only what is between keeps a long note quick.
    val shorter = minOf(parts.size, others.size)
    val start = (0 until shorter).firstOrNull { parts[it] != others[it] } ?: shorter
    val end = (0 until shorter - start).firstOrNull { parts[parts.lastIndex - it] != others[others.lastIndex - it] } ?: (shorter - start)
    val between = commonBetween(parts.subList(start, parts.size - end), others.subList(start, others.size - end))
    return (0 until start).toSet() + between.map { it + start } + (parts.size - end until parts.size)
}

/** [commonParts] of the parts that differ at their start and end, every one of [parts] compared with every one of [others]. */
private fun commonBetween(
    parts: List<String>,
    others: List<String>,
): Set<Int> {
    val lengths = Array(parts.size + 1) { IntArray(others.size + 1) }
    for (i in parts.indices.reversed()) {
        for (j in others.indices.reversed()) {
            lengths[i][j] = if (parts[i] == others[j]) lengths[i + 1][j + 1] + 1 else maxOf(lengths[i + 1][j], lengths[i][j + 1])
        }
    }
    val common = mutableSetOf<Int>()
    var i = 0
    var j = 0
    while (i < parts.size && j < others.size) {
        when {
            parts[i] == others[j] -> {
                common += i
                i++
                j++
            }

            lengths[i + 1][j] >= lengths[i][j + 1] -> {
                i++
            }

            else -> {
                j++
            }
        }
    }
    return common
}
