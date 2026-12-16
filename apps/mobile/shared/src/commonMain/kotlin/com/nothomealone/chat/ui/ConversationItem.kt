package com.nothomealone.chat.ui

import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageBlock
import com.nothomealone.chat.data.groupMessages
import com.nothomealone.chat.data.positionIn
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone

/** One row of the conversation's list, oldest first: a day's label, "New messages", or a message. */
internal sealed interface ConversationItem {
    /** The list's key, stable as older pages load above it. */
    val key: String

    data class Day(
        val date: LocalDate,
    ) : ConversationItem {
        override val key: String get() = "day-$date"
    }

    data object NewMessages : ConversationItem {
        override val key: String get() = "new-messages"
    }

    data class Item(
        val message: Message,
        val position: GroupPosition,
        /** The members whose newest read message this is. */
        val seenBy: List<String>,
    ) : ConversationItem {
        override val key: String get() = message.id
    }
}

/**
 * The messages as the list draws them: [groupMessages]' days and runs laid out flat, each day under its
 * label, "New messages" above [newMessagesFrom], each message with its place in its run and [seenBy].
 */
internal fun conversationItems(
    messages: List<Message>,
    newMessagesFrom: String?,
    seenBy: Map<String, List<String>>,
    timeZone: TimeZone,
): List<ConversationItem> =
    groupMessages(messages, newMessagesFrom, timeZone).flatMap { day ->
        listOf(ConversationItem.Day(day.date)) +
            day.blocks.flatMap { block ->
                when (block) {
                    MessageBlock.NewMessages -> {
                        listOf(ConversationItem.NewMessages)
                    }

                    is MessageBlock.Group -> {
                        block.messages.mapIndexed { index, message ->
                            ConversationItem.Item(message, positionIn(index, block.messages.size), seenBy[message.id].orEmpty())
                        }
                    }
                }
            }
    }
