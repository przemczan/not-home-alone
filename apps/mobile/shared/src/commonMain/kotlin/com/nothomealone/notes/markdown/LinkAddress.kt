package com.nothomealone.notes.markdown

/** The schemes a link may use, as the web's `isAllowedLinkAddress` (design-system MarkdownEditor/extensions.ts). */
private val allowedSchemes = setOf("http", "https", "mailto")
private val schemePattern = Regex("^([a-z][a-z\\d+.-]*):", RegexOption.IGNORE_CASE)
private val relativePattern = Regex("^(?:/|\\.\\.?/|[#?])")

/** The address without the ASCII whitespace and control characters a browser ignores in a URL. */
private fun compactAddress(address: String): String = address.filter { it > ' ' && it != '\u007f' }

/**
 * True for the link addresses Markdown text may hold: `http:`, `https:`, `mailto:` and relative addresses.
 * Anything else, such as `javascript:` or `data:`, is refused. Characters a browser skips are removed
 * first, so `java\tscript:` is caught too. The web's rule, ported.
 */
fun isAllowedLinkAddress(address: String): Boolean {
    val compact = compactAddress(address)
    if (compact.isEmpty()) return false
    val scheme = schemePattern.find(compact)?.groupValues?.get(1) ?: return true
    return scheme.lowercase() in allowedSchemes
}

/**
 * The address a member typed, as a link stores it: trimmed, and with `https://` added to a bare domain
 * such as `example.com`. Relative addresses (`/…`, `./…`, `../…`, `#…`, `?…`) stay as they are. The web's
 * rule, ported.
 */
fun normaliseLinkAddress(address: String): String {
    val trimmed = address.trim()
    if (trimmed.isEmpty() || schemePattern.containsMatchIn(trimmed) || relativePattern.containsMatchIn(trimmed)) return trimmed
    return "https://$trimmed"
}
