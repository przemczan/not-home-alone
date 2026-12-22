package com.nothomealone.chat.data

import com.nothomealone.links.ResolvedLink
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.ui.mentions.plainMessageText

// The conversation list on the phone, after the web's conversation-list-model.ts: one list,
// not the web's Rooms and People, as the phone has no room beside the conversation for two.

/**
 * The conversations in the list's order: General first, then the rest by their latest message, newest
 * first; one with no message yet by when it was made.
 */
fun orderConversations(conversations: List<Conversation>): List<Conversation> {
    val (general, others) = conversations.partition { it.kind == ConversationKind.General }
    return general + others.sortedByDescending { it.lastMessageAt ?: it.createdAt }
}

/** A conversation's latest message as its row shows it: who wrote it and its first line. */
data class RowPreview(
    /** The author's name; null when the viewer wrote it, which shows as "You". */
    val authorName: String?,
    /** The text with each mention as `@Name`; empty for files or a link alone. */
    val text: String,
    val fileCount: Int,
    /** The item the message links to, whose label shows when it has no text; null for none. */
    val link: ResolvedLink?,
)

/** One row of the conversation list: the conversation, a direct message's other member, and its latest message. */
data class ConversationRow(
    val conversation: Conversation,
    /** The other member of a direct message; null for a room, or for someone no longer known. */
    val partner: Member?,
    /** Null while nobody has written yet. */
    val preview: RowPreview?,
)

/**
 * The list's rows in [orderConversations]' order, each named from [members]; a member nobody knows any
 * more shows as [unknownName], in a mention as in the author's place.
 */
fun conversationRowsOf(
    conversations: List<Conversation>,
    members: List<Member>,
    viewerId: String?,
    unknownName: String,
): List<ConversationRow> {
    val byId = members.associateBy { it.id }
    val nameOf: (String) -> String = { memberId -> byId[memberId]?.displayName ?: unknownName }
    return orderConversations(conversations).map { conversation ->
        ConversationRow(
            conversation = conversation,
            partner = directMessagePartner(conversation, viewerId)?.let(byId::get),
            preview =
                conversation.lastMessage?.let { last ->
                    RowPreview(
                        authorName = if (last.authorId == viewerId) null else nameOf(last.authorId),
                        // One line: a message's new lines would break the row's single line of preview.
                        text = plainMessageText(last.text, nameOf).replace('\n', ' ').trim(),
                        fileCount = last.fileCount,
                        link = last.link,
                    )
                },
        )
    }
}

/** The most an unread count shows; more shows as "99+". */
const val UNREAD_SHOWN_MAX: Int = 99

/** An unread count as a badge shows it: "99+" past [UNREAD_SHOWN_MAX]. */
fun unreadLabel(count: Int): String = if (count > UNREAD_SHOWN_MAX) "$UNREAD_SHOWN_MAX+" else count.toString()

/** The other member of a direct message; null for a room, or one nobody else is in any more. */
fun directMessagePartner(
    conversation: Conversation,
    viewerId: String?,
): String? = if (conversation.kind == ConversationKind.Direct) conversation.memberIds.firstOrNull { it != viewerId } else null

/** The member's direct message with [memberId], if they have one. */
fun findDirectMessage(
    conversations: List<Conversation>,
    memberId: String,
): Conversation? = conversations.firstOrNull { it.kind == ConversationKind.Direct && memberId in it.memberIds }

/** The members the viewer may add to a conversation or write to: every active one but them, by name. */
fun otherMembers(
    members: List<Member>,
    viewerId: String?,
): List<Member> = members.filter { it.state == MemberState.Active && it.id != viewerId }.sortedBy { it.displayName.lowercase() }

/** Who is in a room, the viewer first and then the others by name: those they may mention in it, and themselves. */
fun membersInRoom(
    conversation: Conversation,
    members: List<Member>,
    viewerId: String?,
): List<Member> = listOfNotNull(members.firstOrNull { it.id == viewerId }) + mentionCandidates(conversation, members, viewerId)

/**
 * Whom the viewer may mention in [conversation]: those who see it, active and not the viewer. Everyone in
 * General and a family room; a private room's or a direct message's own members.
 */
fun mentionCandidates(
    conversation: Conversation,
    members: List<Member>,
    viewerId: String?,
): List<Member> {
    val others = otherMembers(members, viewerId)
    return when (conversation.kind) {
        ConversationKind.General, ConversationKind.FamilyRoom -> others
        ConversationKind.PrivateRoom, ConversationKind.Direct -> others.filter { it.id in conversation.memberIds }
    }
}
