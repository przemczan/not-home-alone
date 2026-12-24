package com.nothomealone.text

/**
 * [text] as a search compares it: lower-case, with accents removed letter by letter ("Puławska" as "pulawska"), so each
 * letter keeps its place and a match's range is the original's too.
 */
fun foldForSearch(text: String): String = buildString(text.length) { text.forEach { append(foldLetter(it.lowercaseChar())) } }

/** Whether [typed] is anywhere in this text, as every list of the app is searched: without case or accents. */
fun String.isFoundBy(typed: String): Boolean = foldForSearch(typed) in foldForSearch(this)

private fun foldLetter(letter: Char): Char = FOLDED[letter] ?: letter

private val FOLDED: Map<Char, Char> =
    listOf(
        "ąàáâãäåā" to 'a',
        "ćçčĉ" to 'c',
        "ďđ" to 'd',
        "ęèéêëěē" to 'e',
        "ìíîïī" to 'i',
        "ł" to 'l',
        "ńñňņ" to 'n',
        "óòôõöøō" to 'o',
        "ř" to 'r',
        "śšş" to 's',
        "ťţ" to 't',
        "ùúûüůū" to 'u',
        "ýÿ" to 'y',
        "źżž" to 'z',
    ).flatMap { (letters, plain) -> letters.map { it to plain } }.toMap()

/**
 * The letters of [text] a server's search matched [query] by: each word of the text starting with a word typed, up to
 * where the typed one ends.
 */
fun wordStartRanges(
    text: String,
    query: String,
): List<IntRange> {
    val typed = Word.findAll(foldForSearch(query)).map { it.value }.toList()
    return Word
        .findAll(foldForSearch(text))
        .mapNotNull { word ->
            typed.filter(word.value::startsWith).maxOfOrNull { it.length }?.let { length ->
                word.range.first until word.range.first + length
            }
        }.toList()
}

private val Word = Regex("[\\p{L}\\p{N}]+")
