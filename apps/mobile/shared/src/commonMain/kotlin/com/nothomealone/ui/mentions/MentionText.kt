package com.nothomealone.ui.mentions

// A message stores a mention as the token `<@memberId>`, never the name, so a renamed member shows their
// new name (packages/contracts/src/mentions.ts, design-system 0014). The composer shows `@Name` as one
// piece, a [MentionValue]; these turn one into the other (ported from the web's mention-text.ts).

/** A run of a message's text: plain text, or a mention of a member by id. */
sealed interface MessageSegment {
    data class Text(
        val text: String,
    ) : MessageSegment

    data class Mention(
        val memberId: String,
    ) : MessageSegment
}

private val MENTION_TOKEN = Regex("<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>")

/** The token a message stores for a mention of [memberId]. */
fun mentionToken(memberId: String): String = "<@$memberId>"

/**
 * Splits a stored text into text and mention segments, in order. Neighbouring text is never split, and
 * only a token holding a well-formed id is a mention; anything else stays text.
 */
fun parseMessageText(text: String): List<MessageSegment> {
    val segments = mutableListOf<MessageSegment>()
    var textStart = 0
    for (match in MENTION_TOKEN.findAll(text)) {
        if (match.range.first > textStart) segments += MessageSegment.Text(text.substring(textStart, match.range.first))
        segments += MessageSegment.Mention(match.groupValues[1].lowercase())
        textStart = match.range.last + 1
    }
    if (textStart < text.length) segments += MessageSegment.Text(text.substring(textStart))
    return segments
}

/** A stored text as one line of plain words, each mention as `@Name`: a list row's or a quote's preview. */
fun plainMessageText(
    text: String,
    nameOf: (memberId: String) -> String,
): String =
    parseMessageText(text).joinToString("") { segment ->
        when (segment) {
            is MessageSegment.Text -> segment.text
            is MessageSegment.Mention -> "@" + nameOf(segment.memberId)
        }
    }

/** A mention in the composer: `@Name` at [start] until [end] (exclusive) of its text. */
data class MentionRange(
    val start: Int,
    val end: Int,
    val memberId: String,
)

/**
 * What the composer holds: the text as shown, each mention as `@Name`, and where the mentions are, in
 * order, never overlapping. A mention is one piece: an edit that touches it removes it whole ([edited]).
 */
data class MentionValue(
    val text: String = "",
    val mentions: List<MentionRange> = emptyList(),
) {
    val isBlank: Boolean get() = text.isBlank()

    /**
     * This value after the text field changed its text to [newText]. The change is what lies between the
     * two texts' common start and end. A mention it deletes into goes whole, its rest of `@Name` too, so
     * Backspace after a mention removes it at once; text typed inside a mention turns it into plain text.
     * Mentions before the change stay, those after it move with it.
     */
    fun edited(newText: String): MentionValue {
        if (newText == text) return this
        val prefix = text.commonPrefixWith(newText).length
        val maxSuffix = minOf(text.length, newText.length) - prefix
        val suffix =
            text
                .reversed()
                .commonPrefixWith(newText.reversed())
                .length
                .coerceAtMost(maxSuffix)
        val changeEnd = text.length - suffix
        val inserted = newText.substring(prefix, newText.length - suffix)
        val touched =
            mentions.filter {
                (it.start < changeEnd && it.end > prefix) ||
                    (inserted.isNotEmpty() && it.start < prefix && it.end > prefix)
            }
        if (touched.isEmpty() || inserted.isNotEmpty()) {
            val delta = newText.length - text.length
            return MentionValue(
                text = newText,
                mentions =
                    mentions.mapNotNull { mention ->
                        when {
                            mention in touched -> null
                            mention.end <= prefix -> mention
                            else -> mention.copy(start = mention.start + delta, end = mention.end + delta)
                        }
                    },
            )
        }
        // A deletion into a mention: delete the whole of every mention it touched, with what it deleted.
        val deleteStart = minOf(prefix, touched.minOf { it.start })
        val deleteEnd = maxOf(changeEnd, touched.maxOf { it.end })
        val removed = deleteEnd - deleteStart
        return MentionValue(
            text = text.removeRange(deleteStart, deleteEnd),
            mentions =
                mentions.mapNotNull { mention ->
                    when {
                        mention.end <= deleteStart -> mention
                        mention.start >= deleteEnd -> mention.copy(start = mention.start - removed, end = mention.end - removed)
                        else -> null
                    }
                },
        )
    }

    /**
     * Puts a mention of [member] in place of the `@query` the member is typing ([query]), followed by a space,
     * and answers the value with where the cursor goes after it.
     */
    fun withMention(
        query: MentionQuery,
        memberId: String,
        name: String,
    ): Pair<MentionValue, Int> {
        val shown = "@$name"
        val replaced = text.replaceRange(query.start, query.end, "$shown ")
        val delta = shown.length + 1 - (query.end - query.start)
        val moved = mentions.map { if (it.start >= query.end) it.copy(start = it.start + delta, end = it.end + delta) else it }
        val added = MentionRange(query.start, query.start + shown.length, memberId)
        return MentionValue(replaced, (moved + added).sortedBy { it.start }) to query.start + shown.length + 1
    }

    /**
     * The `@query` being typed at [cursor]: an `@` at the text's start or after a space or a new line, then
     * letters up to the cursor, with no space; null when there is none, or the cursor is in a mention.
     */
    fun mentionQueryAt(cursor: Int): MentionQuery? {
        if (cursor < 1 || cursor > text.length) return null
        if (mentions.any { cursor > it.start && cursor <= it.end }) return null
        val at = text.lastIndexOf('@', cursor - 1)
        if (at < 0) return null
        if (at > 0 && !text[at - 1].isWhitespace()) return null
        val typed = text.substring(at + 1, cursor)
        if (typed.any { it.isWhitespace() }) return null
        return MentionQuery(start = at, end = cursor, text = typed)
    }
}

/** The `@` being typed and what follows it: [start] is the `@`'s place, [end] the cursor's. */
data class MentionQuery(
    val start: Int,
    val end: Int,
    val text: String,
)

/**
 * Whether [name] is one [query] picks: any word of it starts with what was typed, whatever the case, so
 * "@kow" finds "Anna Kowalska". An empty query picks everyone.
 */
fun mentionMatches(
    name: String,
    query: String,
): Boolean {
    if (query.isEmpty()) return true
    return name.split(' ', '-').any { word -> word.startsWith(query, ignoreCase = true) }
}

/** The text a message stores for what the composer holds: trimmed, each mention as its token. */
fun storedText(value: MentionValue): String {
    val stored = StringBuilder()
    var from = 0
    for (mention in value.mentions.sortedBy { it.start }) {
        stored.append(value.text, from, mention.start).append(mentionToken(mention.memberId))
        from = mention.end
    }
    stored.append(value.text, from, value.text.length)
    return stored.toString().trim()
}

/** A stored text in the composer, to edit it: each token as `@Name`, with [nameOf] naming them. */
fun composerValue(
    text: String,
    nameOf: (memberId: String) -> String,
): MentionValue {
    val shown = StringBuilder()
    val mentions = mutableListOf<MentionRange>()
    for (segment in parseMessageText(text)) {
        when (segment) {
            is MessageSegment.Text -> {
                shown.append(segment.text)
            }

            is MessageSegment.Mention -> {
                val start = shown.length
                shown.append('@').append(nameOf(segment.memberId))
                mentions += MentionRange(start, shown.length, segment.memberId)
            }
        }
    }
    return MentionValue(shown.toString(), mentions)
}
