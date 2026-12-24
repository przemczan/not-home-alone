package com.nothomealone.chat.data

import com.nothomealone.links.ResolvedLink
import kotlin.time.Instant

// Chat as the screens see it (docs/chat/spec.md), mapped from the generated API's models in ChatMapping.kt.

/** The contracts' `ROOM_NAME_MAX_LENGTH`. */
const val ROOM_NAME_MAX_LENGTH: Int = 80

/** What a conversation is (docs/chat/decisions/0001). */
enum class ConversationKind {
    /** The family's room everyone is in; it can't be renamed, left or deleted. */
    General,

    /** A room everyone with view sees. */
    FamilyRoom,

    /** A room of the members picked. */
    PrivateRoom,

    /** Two members. */
    Direct,
}

/** What the member may do with a conversation, as the server tells it. */
data class ConversationCan(
    val post: Boolean,
    val rename: Boolean,
    val delete: Boolean,
    val addMembers: Boolean,
    val leave: Boolean,
)

/** A conversation's latest message, which its row in the list shows. */
data class LastMessage(
    val id: String,
    val authorId: String,
    /** The stored text, mentions as `<@memberId>` tokens; empty for files or a link alone. */
    val text: String,
    val fileCount: Int,
    /** The item it links to, as the member sees it now; null for none. */
    val link: ResolvedLink?,
    val createdAt: Instant,
)

data class Conversation(
    val id: String,
    val kind: ConversationKind,
    /** A room's own name; null for General, whose name is translated, and for a direct message. */
    val name: String?,
    val createdBy: String?,
    val createdAt: Instant,
    val lastMessageAt: Instant?,
    val lastMessage: LastMessage?,
    val memberIds: List<String>,
    /** A direct message with a removed member: read only. */
    val closed: Boolean,
    val pinnedCount: Int,
    val unreadCount: Int,
    val lastReadMessageId: String?,
    /** The first message the member hadn't read, where "New messages" goes; null when they read everything. */
    val firstUnreadMessageId: String?,
    val can: ConversationCan,
)

/** What the member may do with a message, as the server tells it. */
data class MessageCan(
    val edit: Boolean,
    val delete: Boolean,
    val reply: Boolean,
    val react: Boolean,
    val pin: Boolean,
)

/** One emoji given to a message, and who gave it, in the order they did. */
data class Reaction(
    val emoji: String,
    val memberIds: List<String>,
)

/** The message a reply quotes, as it was when quoted or as it is now. */
data class ReplyQuote(
    val messageId: String,
    val authorId: String,
    /** Null once the quoted message was deleted. */
    val text: String?,
    val fileCount: Int,
    val firstFileName: String?,
    /** The item the quoted message links to, as the member sees it now; null for none or once deleted. */
    val link: ResolvedLink?,
    val deleted: Boolean,
)

/** Who pinned a message and when. */
data class PinMark(
    val by: String,
    val at: Instant,
)

/**
 * A file sent with a message, which its bubble shows and the image viewer opens. Its
 * addresses are whole URLs on the signed-in server.
 */
data class MessageFile(
    val id: String,
    val name: String,
    val mediaType: String,
    /** In bytes. */
    val size: Long,
    val kind: MessageFileKind,
    /** The original, as sent, without metadata for an image or a video (docs/chat/decisions/0004). */
    val url: String,
    /** An image's or a video poster's copy of at most 400 px; null when the server made none. */
    val thumbnailUrl: String?,
    /** Its copy of at most 1600 px, which the viewer shows; null when the server made none. */
    val displayUrl: String?,
    /** The image's or poster's upright size in px, when known. */
    val width: Int?,
    val height: Int?,
)

/** How a file shows: an image or a video with copies as a picture, anything else as a row that downloads it. */
enum class MessageFileKind { Image, Video, Audio, File }

data class Message(
    val id: String,
    val conversationId: String,
    val authorId: String,
    /**
     * The stored text, mentions as `<@memberId>` tokens ([com.nothomealone.ui.mentions.parseMessageText]); empty
     * for files or a link alone; a [poll]'s question.
     */
    val text: String,
    val files: List<MessageFile>,
    /** The item it links to, as the member sees it now; null for none or once deleted. */
    val link: ResolvedLink?,
    val createdAt: Instant,
    val editedAt: Instant?,
    /** Set once deleted: the bubble shows "Message deleted" in its place. */
    val deletedAt: Instant?,
    val replyTo: ReplyQuote?,
    val mentionIds: List<String>,
    val reactions: List<Reaction>,
    val pinned: PinMark?,
    val can: MessageCan,
    /** The poll it asks; null for any other message. */
    val poll: Poll? = null,
) {
    val deleted: Boolean get() = deletedAt != null
}

/** A conversation's messages loaded so far, oldest first, and whether older ones are left to load. */
data class ConversationMessages(
    val messages: List<Message>,
    val hasOlder: Boolean,
)

/** One page of the messages found by their text, newest first, and how many there are in all. */
data class FoundMessages(
    val messages: List<Message>,
    val total: Int,
    /** Asks for the next page; null on the last one. */
    val nextCursor: String?,
)

/** A file sent in a conversation, with the message it came with. */
data class ConversationFile(
    val file: MessageFile,
    val messageId: String,
    val authorId: String,
    val sentAt: Instant,
)

/** One page of a conversation's files, the newest message's first, and how many there are in all. */
data class ConversationFiles(
    val files: List<ConversationFile>,
    val total: Int,
    /** Asks for the next page; null on the last one. */
    val nextCursor: String?,
)

/** The two parts a conversation's files show in: pictures as a grid, the rest as rows. */
enum class ConversationFileGroup { PhotosAndVideos, OtherFiles }

/** A pinned message, the latest pinned first. */
data class Pin(
    val message: Message,
    val pinnedBy: String,
    val pinnedAt: Instant,
)

/** The newest message a member read in a conversation, which "Seen by" shows. */
data class ReadPosition(
    val memberId: String,
    val messageId: String,
    val readAt: Instant,
)

/** The member's read position after [ChatRepository.markRead], and their unread count left. */
data class MarkedRead(
    val lastReadMessageId: String,
    val unreadCount: Int,
)
