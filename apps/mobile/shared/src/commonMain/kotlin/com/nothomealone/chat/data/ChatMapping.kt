package com.nothomealone.chat.data

import com.nothomealone.api.models.CreateChatRoom201Response
import com.nothomealone.api.models.EditChatMessage200Response
import com.nothomealone.api.models.GetChatConversation200Response
import com.nothomealone.api.models.GetChatConversation200ResponseLastMessage
import com.nothomealone.api.models.ListChatConversations200ResponseConversationsInner
import com.nothomealone.api.models.ListChatConversations200ResponseConversationsInnerCan
import com.nothomealone.api.models.ListChatConversations200ResponseConversationsInnerLastMessage
import com.nothomealone.api.models.ListChatFiles200Response
import com.nothomealone.api.models.ListChatFiles200ResponseFilesInnerFile
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInner
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerCan
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerFilesInner
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerPinned
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerPoll
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerPollCan
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInnerReplyTo
import com.nothomealone.api.models.ListChatPins200ResponsePinsInner
import com.nothomealone.api.models.ListChatPins200ResponsePinsInnerMessage
import com.nothomealone.api.models.ListChatReadPositions200ResponseReadPositionsInner
import com.nothomealone.api.models.OpenChatDirectMessage200Response
import com.nothomealone.api.models.PostChatMessage201Response
import com.nothomealone.api.models.PostChatMessage201ResponseFilesInner
import com.nothomealone.api.models.PostChatMessage201ResponsePoll
import com.nothomealone.api.models.PostChatMessageRequestPoll
import com.nothomealone.api.models.RenameChatConversation200Response
import com.nothomealone.api.models.SearchChatMessages200Response
import com.nothomealone.api.models.SearchChatMessages200ResponseMessagesInner
import com.nothomealone.links.toResolvedLink
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.format.char
import kotlin.time.Instant

// The generator gives every route its own copy of a conversation and a message; each maps here to one
// model through the same few builders.

internal fun ListChatConversations200ResponseConversationsInner.toConversation(): Conversation =
    conversationOf(
        id = id,
        kind = kind.value,
        name = name,
        createdBy = createdBy,
        createdAt = createdAt,
        lastMessageAt = lastMessageAt,
        lastMessage = lastMessage?.toLastMessage(),
        memberIds = memberIds.filterNotNull(),
        closed = closed,
        pinnedCount = pinnedCount.toInt(),
        unreadCount = unreadCount.toInt(),
        lastReadMessageId = lastReadMessageId,
        firstUnreadMessageId = firstUnreadMessageId,
        can = can,
    )

internal fun GetChatConversation200Response.toConversation(): Conversation =
    conversationOf(
        id,
        kind.value,
        name,
        createdBy,
        createdAt,
        lastMessageAt,
        lastMessage?.toLastMessage(),
        memberIds,
        closed,
        pinnedCount.toInt(),
        unreadCount.toInt(),
        lastReadMessageId,
        firstUnreadMessageId,
        can,
    )

internal fun CreateChatRoom201Response.toConversation(): Conversation =
    conversationOf(
        id,
        kind.value,
        name,
        createdBy,
        createdAt,
        lastMessageAt,
        lastMessage?.toLastMessage(),
        memberIds,
        closed,
        pinnedCount.toInt(),
        unreadCount.toInt(),
        lastReadMessageId,
        firstUnreadMessageId,
        can,
    )

internal fun OpenChatDirectMessage200Response.toConversation(): Conversation =
    conversationOf(
        id,
        kind.value,
        name,
        createdBy,
        createdAt,
        lastMessageAt,
        lastMessage?.toLastMessage(),
        memberIds,
        closed,
        pinnedCount.toInt(),
        unreadCount.toInt(),
        lastReadMessageId,
        firstUnreadMessageId,
        can,
    )

internal fun RenameChatConversation200Response.toConversation(): Conversation =
    conversationOf(
        id,
        kind.value,
        name,
        createdBy,
        createdAt,
        lastMessageAt,
        lastMessage?.toLastMessage(),
        memberIds,
        closed,
        pinnedCount.toInt(),
        unreadCount.toInt(),
        lastReadMessageId,
        firstUnreadMessageId,
        can,
    )

@Suppress("LongParameterList")
private fun conversationOf(
    id: String,
    kind: String,
    name: String?,
    createdBy: String?,
    createdAt: Instant,
    lastMessageAt: Instant?,
    lastMessage: LastMessage?,
    memberIds: List<String>,
    closed: Boolean,
    pinnedCount: Int,
    unreadCount: Int,
    lastReadMessageId: String?,
    firstUnreadMessageId: String?,
    can: ListChatConversations200ResponseConversationsInnerCan,
): Conversation =
    Conversation(
        id = id,
        kind = conversationKindOf(kind),
        name = name,
        createdBy = createdBy,
        createdAt = createdAt,
        lastMessageAt = lastMessageAt,
        lastMessage = lastMessage,
        memberIds = memberIds,
        closed = closed,
        pinnedCount = pinnedCount,
        unreadCount = unreadCount,
        lastReadMessageId = lastReadMessageId,
        firstUnreadMessageId = firstUnreadMessageId,
        can = ConversationCan(post = can.post, rename = can.rename, delete = can.delete, addMembers = can.addMembers, leave = can.leave),
    )

private fun conversationKindOf(value: String): ConversationKind =
    when (value) {
        "general" -> ConversationKind.General
        "family-room" -> ConversationKind.FamilyRoom
        "private-room" -> ConversationKind.PrivateRoom
        else -> ConversationKind.Direct
    }

private fun ListChatConversations200ResponseConversationsInnerLastMessage.toLastMessage(): LastMessage =
    LastMessage(
        id = id,
        authorId = authorId,
        text = text,
        fileCount = fileCount.toInt(),
        link = link?.toResolvedLink(),
        createdAt = createdAt,
    )

private fun GetChatConversation200ResponseLastMessage.toLastMessage(): LastMessage =
    LastMessage(
        id = requireId(id),
        authorId = authorId,
        text = text,
        fileCount = fileCount.toInt(),
        link = link?.toResolvedLink(),
        createdAt = createdAt,
    )

internal fun ListChatMessages200ResponseMessagesInner.toMessage(origin: String): Message =
    Message(
        id = requireId(id),
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files.map { it.toMessageFile(origin) },
        link = link?.toResolvedLink(),
        createdAt = createdAt,
        editedAt = editedAt,
        deletedAt = deletedAt,
        replyTo = replyTo?.toReplyQuote(),
        mentionIds = mentionIds.filterNotNull(),
        reactions = reactions.map { Reaction(it.emoji, it.memberIds.filterNotNull()) },
        pinned = pinned?.toPinMark(),
        can = can.toMessageCan(),
        poll = poll?.toPoll(),
    )

internal fun PostChatMessage201Response.toMessage(origin: String): Message =
    Message(
        id = requireId(id),
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files.map { it.toMessageFile(origin) },
        link = link?.toResolvedLink(),
        createdAt = createdAt,
        editedAt = editedAt,
        deletedAt = deletedAt,
        replyTo = replyTo?.toReplyQuote(),
        mentionIds = mentionIds,
        reactions = reactions.map { Reaction(it.emoji, it.memberIds) },
        pinned = pinned?.toPinMark(),
        can = can.toMessageCan(),
        poll = poll?.toPoll(),
    )

internal fun EditChatMessage200Response.toMessage(origin: String): Message =
    Message(
        id = requireId(id),
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files.map { it.toMessageFile(origin) },
        link = link?.toResolvedLink(),
        createdAt = createdAt,
        editedAt = editedAt,
        deletedAt = deletedAt,
        replyTo = replyTo?.toReplyQuote(),
        mentionIds = mentionIds,
        reactions = reactions.map { Reaction(it.emoji, it.memberIds) },
        pinned = pinned?.toPinMark(),
        can = can.toMessageCan(),
        poll = poll?.toPoll(),
    )

/** A pin, its message's file paths made whole URLs against [origin]. */
internal fun ListChatPins200ResponsePinsInner.toPin(origin: String): Pin =
    Pin(message = message.toMessage(origin), pinnedBy = pinnedBy, pinnedAt = pinnedAt)

private fun ListChatPins200ResponsePinsInnerMessage.toMessage(origin: String): Message =
    Message(
        id = requireId(id),
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files.map { it.toMessageFile(origin) },
        link = link?.toResolvedLink(),
        createdAt = createdAt,
        editedAt = editedAt,
        deletedAt = deletedAt,
        replyTo = replyTo?.toReplyQuote(),
        mentionIds = mentionIds,
        reactions = reactions.map { Reaction(it.emoji, it.memberIds) },
        pinned = pinned?.toPinMark(),
        can = can.toMessageCan(),
        poll = poll?.toPoll(),
    )

internal fun SearchChatMessages200Response.toFoundMessages(origin: String): FoundMessages =
    FoundMessages(messages = messages.map { it.toMessage(origin) }, total = total.toInt(), nextCursor = nextCursor)

private fun SearchChatMessages200ResponseMessagesInner.toMessage(origin: String): Message =
    Message(
        id = requireId(id),
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files.map { it.toMessageFile(origin) },
        link = link?.toResolvedLink(),
        createdAt = createdAt,
        editedAt = editedAt,
        deletedAt = deletedAt,
        replyTo = replyTo?.toReplyQuote(),
        mentionIds = mentionIds,
        reactions = reactions.map { Reaction(it.emoji, it.memberIds) },
        pinned = pinned?.toPinMark(),
        can = can.toMessageCan(),
        poll = poll?.toPoll(),
    )

internal fun ListChatFiles200Response.toConversationFiles(origin: String): ConversationFiles =
    ConversationFiles(
        files = files.map { ConversationFile(it.file.toMessageFile(origin), it.messageId, it.authorId, sentAt = it.createdAt) },
        total = total.toInt(),
        nextCursor = nextCursor,
    )

internal fun ListChatReadPositions200ResponseReadPositionsInner.toReadPosition(): ReadPosition = ReadPosition(memberId, messageId, readAt)

private fun ListChatMessages200ResponseMessagesInnerReplyTo.toReplyQuote(): ReplyQuote =
    ReplyQuote(messageId, authorId, text, fileCount.toInt(), firstFileName, link?.toResolvedLink(), deleted)

private fun ListChatMessages200ResponseMessagesInnerPinned.toPinMark(): PinMark = PinMark(by, at)

private fun ListChatMessages200ResponseMessagesInnerCan.toMessageCan(): MessageCan = MessageCan(edit, delete, reply, react, pin)

private fun ListChatMessages200ResponseMessagesInnerPoll.toPoll(): Poll =
    pollOf(kind.value, several, options.map { Triple(it.id, it.value, it.memberIds.filterNotNull()) }, closed != null, can)

private fun PostChatMessage201ResponsePoll.toPoll(): Poll =
    pollOf(kind.value, several, options.map { Triple(it.id, it.value, it.memberIds) }, closed != null, can)

/** A poll from its [options]' ids, values and voters. */
private fun pollOf(
    kind: String,
    several: Boolean,
    options: List<Triple<String, String, List<String>>>,
    closed: Boolean,
    can: ListChatMessages200ResponseMessagesInnerPollCan,
): Poll {
    val pollKind = pollKindOf(kind)
    return Poll(
        kind = pollKind,
        several = several,
        options = options.map { (id, value, memberIds) -> PollOption(id, pollChoiceOf(pollKind, value), memberIds) },
        closed = closed,
        can = PollCan(vote = can.vote, close = can.close),
    )
}

private fun pollKindOf(value: String): PollKind =
    when (value) {
        "days" -> PollKind.Days
        "days-with-times" -> PollKind.DaysWithTimes
        else -> PollKind.Text
    }

/** An option as the server writes it: its text, `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`. */
private fun pollChoiceOf(
    kind: PollKind,
    value: String,
): PollChoice =
    when (kind) {
        PollKind.Text -> PollChoice.Words(value)
        PollKind.Days -> PollChoice.Day(LocalDate.parse(value))
        PollKind.DaysWithTimes -> PollChoice.DayAndTime(LocalDateTime.parse(value))
    }

internal fun NewPoll.toApi(): PostChatMessageRequestPoll =
    PostChatMessageRequestPoll(
        kind =
            when (kind) {
                PollKind.Text -> PostChatMessageRequestPoll.Kind.text
                PollKind.Days -> PostChatMessageRequestPoll.Kind.days
                PollKind.DaysWithTimes -> PostChatMessageRequestPoll.Kind.daysMinusWithMinusTimes
            },
        several = several,
        options =
            options.map { choice ->
                when (choice) {
                    is PollChoice.Words -> choice.text
                    is PollChoice.Day -> LocalDate.Formats.ISO.format(choice.date)
                    is PollChoice.DayAndTime -> PollDayAndTime.format(choice.clock)
                }
            },
    )

/** `2026-12-26T18:00`: the server takes no seconds. */
private val PollDayAndTime =
    LocalDateTime.Format {
        date(LocalDate.Formats.ISO)
        char('T')
        hour()
        char(':')
        minute()
    }

// The server gives each file's addresses as paths; [origin] makes them whole URLs, as a member's photo's.
private fun ListChatMessages200ResponseMessagesInnerFilesInner.toMessageFile(origin: String): MessageFile =
    MessageFile(
        id,
        name,
        mediaType,
        propertySize,
        fileKindOf(kind.value),
        origin + url,
        thumbnailUrl?.let { origin + it },
        displayUrl?.let { origin + it },
        width?.toInt(),
        height?.toInt(),
    )

private fun PostChatMessage201ResponseFilesInner.toMessageFile(origin: String): MessageFile =
    MessageFile(
        id,
        name,
        mediaType,
        propertySize,
        fileKindOf(kind.value),
        origin + url,
        thumbnailUrl?.let { origin + it },
        displayUrl?.let { origin + it },
        width?.toInt(),
        height?.toInt(),
    )

private fun ListChatFiles200ResponseFilesInnerFile.toMessageFile(origin: String): MessageFile =
    MessageFile(
        id,
        name,
        mediaType,
        propertySize,
        fileKindOf(kind.value),
        origin + url,
        thumbnailUrl?.let { origin + it },
        displayUrl?.let { origin + it },
        width?.toInt(),
        height?.toInt(),
    )

private fun fileKindOf(value: String): MessageFileKind =
    when (value) {
        "image" -> MessageFileKind.Image
        "video" -> MessageFileKind.Video
        "audio" -> MessageFileKind.Audio
        else -> MessageFileKind.File
    }

// The spec makes every id required; the generator reads some as nullable.
private fun requireId(id: String?): String = requireNotNull(id) { "A chat record with no id" }
