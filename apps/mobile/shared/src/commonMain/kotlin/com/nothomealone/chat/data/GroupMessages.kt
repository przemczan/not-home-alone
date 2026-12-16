package com.nothomealone.chat.data

import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes

// Ported from the web's group-messages.ts.

/** How far apart one member's messages may be and still share a group. */
val GROUP_GAP: Duration = 5.minutes

/** A block of a day: a run of one author's messages, or the "New messages" line. */
sealed interface MessageBlock {
    /** One member's messages in a row, each within [GROUP_GAP] of the one before, shown under one name and avatar. */
    data class Group(
        val authorId: String,
        val messages: List<Message>,
    ) : MessageBlock {
        /** Its first message's id. */
        val key: String get() = messages.first().id
    }

    /** "New messages", above the first message the member hadn't read as the conversation opened. */
    data object NewMessages : MessageBlock
}

/** The messages of one local day, under its label. */
data class MessageDay(
    val date: LocalDate,
    val blocks: List<MessageBlock>,
)

/** Where a message sits in its group, which joins the corners between bubbles. */
enum class GroupPosition { Single, First, Middle, Last }

/** Where the [index]th message of a group of [size] sits. */
fun positionIn(
    index: Int,
    size: Int,
): GroupPosition =
    when {
        size == 1 -> GroupPosition.Single
        index == 0 -> GroupPosition.First
        index == size - 1 -> GroupPosition.Last
        else -> GroupPosition.Middle
    }

/**
 * The messages, oldest first, by local day in [timeZone], then grouped: a group ends at another author,
 * more than [GROUP_GAP] after the previous message, a new day, or the "New messages" line, which goes
 * above [newMessagesFrom].
 */
fun groupMessages(
    messages: List<Message>,
    newMessagesFrom: String?,
    timeZone: TimeZone,
): List<MessageDay> {
    val days = mutableListOf<Pair<LocalDate, MutableList<MessageBlock>>>()
    var previous: Message? = null
    for (message in messages) {
        val date = message.createdAt.toLocalDateTime(timeZone).date
        if (days.lastOrNull()?.first != date) days += date to mutableListOf()
        val blocks = days.last().second
        val ruled = message.id == newMessagesFrom
        if (ruled) blocks += MessageBlock.NewMessages
        val last = blocks.lastOrNull()
        val joins =
            !ruled &&
                last is MessageBlock.Group &&
                previous != null &&
                previous.authorId == message.authorId &&
                message.createdAt - previous.createdAt <= GROUP_GAP
        if (joins) {
            blocks[blocks.lastIndex] = last.copy(messages = last.messages + message)
        } else {
            blocks += MessageBlock.Group(authorId = message.authorId, messages = listOf(message))
        }
        previous = message
    }
    return days.map { (date, blocks) -> MessageDay(date, blocks) }
}

/**
 * Whether the newest message loaded is after the member's read position (the web's use-marking-read.ts): it
 * isn't the position itself, nor before it. A position among no loaded message is older than all of them,
 * as the newest page is always loaded.
 */
fun readsFurther(
    messages: List<Message>,
    lastReadMessageId: String?,
): Boolean {
    if (messages.isEmpty()) return false
    if (lastReadMessageId == null) return true
    val position = messages.indexOfFirst { it.id == lastReadMessageId }
    return position == -1 || position < messages.lastIndex
}

/**
 * Who has read up to each message, for its "Seen by" (docs/chat/decisions/0005), by message id: the
 * [activeMemberIds] whose read position it is, but [viewerId] and the message's own author, in the order
 * they read it.
 */
fun seenByOf(
    messages: List<Message>,
    readPositions: List<ReadPosition>,
    viewerId: String?,
    activeMemberIds: Set<String>,
): Map<String, List<String>> {
    val authors = messages.associate { it.id to it.authorId }
    return readPositions
        .filter {
            it.memberId in activeMemberIds && it.memberId != viewerId && it.messageId in authors &&
                authors[it.messageId] != it.memberId
        }.sortedBy { it.readAt }
        .groupBy({ it.messageId }, { it.memberId })
}
