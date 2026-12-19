package com.nothomealone.chat

import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationCan
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.data.LastMessage
import com.nothomealone.chat.data.Message
import com.nothomealone.chat.data.MessageCan
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.data.Pin
import com.nothomealone.chat.data.PinMark
import com.nothomealone.chat.data.Reaction
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.ReplyQuote
import com.nothomealone.chat.ui.ConversationsUiState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.ResolvedLink
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.shell.ShellChrome
import com.nothomealone.ui.mentions.mentionToken
import kotlin.time.Instant

/** When the fakes' content was loaded. */
val LOADED_AT: Instant = Instant.parse("2026-12-16T08:00:00Z")

/**
 * The family's chat the screens' tests show, as on design 7.1 and 7.2, seen by Anna ([ANNA]) on Wednesday
 * 16 December 2026 at 10:00 UTC ([NOW]). Ids are UUIDs, as a mention's token needs one.
 */
object ChatStates {
    const val ANNA = "00000000-0000-4000-8000-000000000001"
    const val TOMEK = "00000000-0000-4000-8000-000000000002"
    const val OLA = "00000000-0000-4000-8000-000000000003"
    const val JAN = "00000000-0000-4000-8000-000000000004"

    /** Removed from the family: their direct message with Anna stays, closed. */
    const val GRANDMA = "00000000-0000-4000-8000-000000000005"

    const val GENERAL = "c-general"
    const val BIRTHDAY = "c-birthday"
    const val DM_TOMEK = "c-dm-tomek"
    const val PARENTS = "c-parents"
    const val DM_OLA = "c-dm-ola"
    const val DM_JAN = "c-dm-jan"

    val NOW: Instant = Instant.parse("2026-12-16T10:00:00Z")

    fun member(
        id: String,
        name: String,
        colour: String,
        state: MemberState = MemberState.Active,
    ) = Member(id = id, displayName = name, colour = colour, avatarUrl = null, state = state)

    val members =
        listOf(
            member(ANNA, "Anna", "teal"),
            member(TOMEK, "Tomek", "orange"),
            member(OLA, "Ola", "pink"),
            member(JAN, "Jan", "green"),
            member(GRANDMA, "Grandma", "violet", MemberState.Removed),
        )

    /** What a member may do: [all] for the room's maker, [postOnly] for General and a direct message. */
    val all = ConversationCan(post = true, rename = true, delete = true, addMembers = true, leave = true)
    val postOnly = ConversationCan(post = true, rename = false, delete = false, addMembers = false, leave = false)

    /** A family room's maker: rename and delete, but no members to add or leave, as everyone is in it. */
    val familyRoomMaker = ConversationCan(post = true, rename = true, delete = true, addMembers = false, leave = false)

    fun last(
        authorId: String,
        text: String,
        at: String,
        fileCount: Int = 0,
        id: String = "last-$at",
        link: ResolvedLink? = null,
    ) = LastMessage(id = id, authorId = authorId, text = text, fileCount = fileCount, link = link, createdAt = Instant.parse(at))

    fun conversation(
        id: String,
        kind: ConversationKind,
        name: String? = null,
        last: LastMessage? = null,
        memberIds: List<String> = emptyList(),
        unread: Int = 0,
        can: ConversationCan = postOnly,
        createdBy: String? = ANNA,
        createdAt: String = "2026-11-01T10:00:00Z",
        closed: Boolean = false,
        pinnedCount: Int = 0,
    ) = Conversation(
        id = id,
        kind = kind,
        name = name,
        createdBy = createdBy,
        createdAt = Instant.parse(createdAt),
        lastMessageAt = last?.createdAt,
        lastMessage = last,
        memberIds = memberIds,
        closed = closed,
        pinnedCount = pinnedCount,
        unreadCount = unread,
        lastReadMessageId = null,
        firstUnreadMessageId = null,
        can = can,
    )

    fun general(
        last: LastMessage? = last(JAN, "${mentionToken(ANNA)} can Kuba come over after school?", "2026-12-16T09:15:00Z"),
        unread: Int = 1,
    ) = conversation(GENERAL, ConversationKind.General, last = last, unread = unread, createdBy = null, pinnedCount = 1)

    fun directMessage(
        id: String,
        with: String,
        last: LastMessage? = null,
        unread: Int = 0,
        closed: Boolean = false,
    ) = conversation(id, ConversationKind.Direct, last = last, memberIds = listOf(ANNA, with), unread = unread, closed = closed)

    /** As on design 7.1, in an order of the server's that isn't the list's. */
    val conversations =
        listOf(
            conversation(
                PARENTS,
                ConversationKind.PrivateRoom,
                name = "Parents",
                last = last(TOMEK, "The bike is hidden in the garage", "2026-12-15T20:30:00Z"),
                memberIds = listOf(ANNA, TOMEK),
                can = all,
            ),
            directMessage(DM_JAN, JAN, last(ANNA, "Dinner's ready, come down", "2026-12-02T18:00:00Z")),
            conversation(
                BIRTHDAY,
                ConversationKind.FamilyRoom,
                name = "Jan's birthday",
                last = last(OLA, "Can the cake have sprinkles?", "2026-12-16T08:50:00Z"),
                unread = 2,
                can = familyRoomMaker,
            ),
            directMessage(DM_TOMEK, TOMEK, last(ANNA, "Yes, the red one. See you at 19:00", "2026-12-16T08:12:00Z")),
            general(),
            directMessage(DM_OLA, OLA, last(OLA, "Thank you mama!", "2026-12-13T17:00:00Z")),
        )

    /** The list's order of [conversations]. */
    val listOrder = listOf(GENERAL, BIRTHDAY, DM_TOMEK, PARENTS, DM_OLA, DM_JAN)

    val ownCan = MessageCan(edit = true, delete = true, reply = true, react = true, pin = true)
    val othersCan = MessageCan(edit = false, delete = false, reply = true, react = true, pin = true)

    /** Where the fixtures' files are, which [TestImages] draws pictures for. */
    const val FILES = "https://family.example/api/v1/chat/files"

    /** A file the server made no copies of, as it does for any file but an image or a video. */
    fun file(
        id: String,
        name: String,
        kind: MessageFileKind = MessageFileKind.Image,
        mediaType: String = "image/jpeg",
        size: Long = 120_000,
    ) = MessageFile(
        id = id,
        name = name,
        mediaType = mediaType,
        size = size,
        kind = kind,
        url = "$FILES/$id",
        thumbnailUrl = null,
        displayUrl = null,
        width = if (kind == MessageFileKind.Image) 1200 else null,
        height = if (kind == MessageFileKind.Image) 900 else null,
    )

    /** A photo, or a video's poster, with the server's thumbnail and display copy, [width] × [height] upright. */
    fun photo(
        id: String,
        name: String,
        width: Int = 1600,
        height: Int = 1200,
        kind: MessageFileKind = MessageFileKind.Image,
        mediaType: String = "image/jpeg",
        size: Long = 3_250_586,
    ) = file(id, name, kind, mediaType, size).copy(
        thumbnailUrl = "$FILES/$id/thumbnail",
        displayUrl = "$FILES/$id/display",
        width = width,
        height = height,
    )

    fun message(
        id: String,
        authorId: String,
        text: String,
        at: String,
        conversationId: String = GENERAL,
        files: List<MessageFile> = emptyList(),
        link: ResolvedLink? = null,
        replyTo: ReplyQuote? = null,
        reactions: List<Reaction> = emptyList(),
        pinned: PinMark? = null,
        editedAt: String? = null,
        deletedAt: String? = null,
        viewerId: String = ANNA,
    ) = Message(
        id = id,
        conversationId = conversationId,
        authorId = authorId,
        text = text,
        files = files,
        link = link,
        createdAt = Instant.parse(at),
        editedAt = editedAt?.let(Instant::parse),
        deletedAt = deletedAt?.let(Instant::parse),
        replyTo = replyTo,
        mentionIds = Regex("<@([0-9a-f-]{36})>").findAll(text).map { it.groupValues[1] }.toList(),
        reactions = reactions,
        pinned = pinned,
        can = if (authorId == viewerId) ownCan else othersCan,
    )

    /** General's messages, oldest first, as on design 7.2: a reply, reactions, a pin, files and a mention. */
    val generalMessages =
        listOf(
            message("g1", TOMEK, "Who's picking up Ola today?", "2026-12-15T16:00:00Z"),
            message(
                "g2",
                ANNA,
                "I will, I finish at 15:00",
                "2026-12-15T16:02:00Z",
                reactions = listOf(Reaction("👍", listOf(TOMEK, JAN))),
            ),
            message(
                "g3",
                TOMEK,
                "Shopping list for the weekend is up",
                "2026-12-16T08:00:00Z",
                pinned = PinMark(by = ANNA, at = Instant.parse("2026-12-16T08:05:00Z")),
            ),
            message("g4", OLA, "", "2026-12-16T08:30:00Z", files = listOf(photo("f1", "drawing.jpg"), photo("f2", "cat.jpg"))),
            message(
                "g5",
                ANNA,
                "Sure, after 16:00",
                "2026-12-16T09:00:00Z",
                replyTo =
                    ReplyQuote(
                        "g1",
                        TOMEK,
                        "Who's picking up Ola today?",
                        fileCount = 0,
                        firstFileName = null,
                        link = null,
                        deleted = false,
                    ),
            ),
            message("g6", JAN, "${mentionToken(ANNA)} can Kuba come over after school?", "2026-12-16T09:15:00Z"),
        )

    val messages: Map<String, ConversationMessages> =
        mapOf(GENERAL to ConversationMessages(generalMessages, hasOlder = false))

    val pins: Map<String, List<Pin>> =
        mapOf(GENERAL to listOf(Pin(generalMessages[2], pinnedBy = ANNA, pinnedAt = Instant.parse("2026-12-16T08:05:00Z"))))

    val readPositions: Map<String, List<ReadPosition>> =
        mapOf(
            GENERAL to
                listOf(
                    ReadPosition(ANNA, "g5", Instant.parse("2026-12-16T09:00:00Z")),
                    ReadPosition(TOMEK, "g5", Instant.parse("2026-12-16T09:05:00Z")),
                    ReadPosition(OLA, "g4", Instant.parse("2026-12-16T08:30:00Z")),
                ),
        )

    fun listState(
        conversations: List<Conversation> = this.conversations,
        members: List<Member> = this.members,
        mayStart: Boolean = true,
    ) = ConversationsUiState(
        conversations = LoadState.Content(conversations, LOADED_AT),
        members = members,
        viewerId = ANNA,
        mayStart = mayStart,
    )

    /** What the shell gives a tab root's top bar. */
    val chrome =
        ShellChrome(
            member = SignedInMember(ANNA, "Anna", isAdmin = true, role = MemberRole.Parent, colour = "teal"),
            avatarPhotoUrl = null,
            unreadNotifications = 3,
            onOpenNotifications = {},
            onOpenAccount = {},
        )
}
