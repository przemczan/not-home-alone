package com.nothomealone.shoppinglist.data

/** How many suggestions the add field shows at most. */
const val SUGGESTIONS_SHOWN: Int = 5

/** A name as names are matched: trimmed, whatever the case. */
fun normaliseName(name: String): String = name.trim().lowercase()

/**
 * What the add field suggests for [text] (design 6.3): the favourites while it is empty, else the
 * suggestions whose name holds the text, favourites first. Each group keeps the server's ranking; at most
 * [SUGGESTIONS_SHOWN].
 */
fun suggestionsFor(
    suggestions: List<Suggestion>,
    text: String,
): List<Suggestion> {
    val typed = normaliseName(text)
    return suggestions
        .filter { if (typed.isEmpty()) it.favourite else normaliseName(it.name).contains(typed) }
        .sortedByDescending { it.favourite }
        .take(SUGGESTIONS_SHOWN)
}

/** The family's favourites, as the history screen's first section shows them. */
fun favourites(suggestions: List<Suggestion>): List<Suggestion> = suggestions.filter { it.favourite }

/** What was bought on shared lists, as the history screen's second section shows it. */
fun history(suggestions: List<Suggestion>): List<Suggestion> = suggestions.filter { it.historyId != null }

/** The family's favourite of this name, if it starred one. */
fun favouriteNamed(
    suggestions: List<Suggestion>,
    name: String,
): Suggestion? {
    val wanted = normaliseName(name)
    return suggestions.firstOrNull { it.favourite && normaliseName(it.name) == wanted }
}
