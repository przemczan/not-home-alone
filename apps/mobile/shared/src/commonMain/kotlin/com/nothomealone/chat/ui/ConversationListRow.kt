package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.UNREAD_SHOWN_MAX
import com.nothomealone.links.moduleLinkLabel
import com.nothomealone.members.Member
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_general
import com.nothomealone.resources.chat_list_preview
import com.nothomealone.resources.chat_list_preview_own
import com.nothomealone.resources.chat_list_unread
import com.nothomealone.resources.chat_messages_yesterday
import com.nothomealone.resources.chat_screens_no_messages_yet
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * A chat's row: its picture, its name, its latest message and when that came, with the name in bold and a count while
 * there are unread messages. A tap calls [onOpen], holding it [onOptions].
 */
@Composable
internal fun ConversationListRow(
    row: ConversationRow,
    now: Instant,
    timeZone: TimeZone,
    onOpen: () -> Unit,
    onOptions: () -> Unit,
) {
    val conversation = row.conversation
    val unread = conversation.unreadCount
    ScreenRow(
        title = conversationTitle(row),
        supporting = previewText(row),
        value = conversation.lastMessageAt?.let { listTime(it, now, timeZone) },
        lead = { ConversationLead(conversation.kind, row.partner) },
        trailing = if (unread > 0) ({ UnreadCount(unread) }) else null,
        emphasis = if (unread > 0) RowEmphasis.New else RowEmphasis.Plain,
        onOptions = onOptions,
        onClick = onOpen,
    )
}

/** The count, which a screen reader hears whole and as "120 unread". */
@Composable
private fun UnreadCount(unread: Int) {
    val spoken = pluralStringResource(Res.plurals.chat_list_unread, unread, unread)
    Box(modifier = Modifier.clearAndSetSemantics { contentDescription = spoken }) { Count(count = unread, max = UNREAD_SHOWN_MAX) }
}

/** A chat's picture at its row's start: the kind's icon, or the other member of a direct message. */
@Composable
internal fun ConversationLead(
    kind: ConversationKind,
    partner: Member?,
) {
    if (kind == ConversationKind.Direct && partner != null) MemberLead(partner) else LeadTile(kindIcon(kind))
}

/** A member's avatar at the start of a row that names them, so it isn't read out. */
@Composable
internal fun MemberLead(member: Member) {
    Avatar(
        name = member.displayName,
        color = memberColor(member.colour),
        size = AvatarSize.Md,
        photoUrl = member.avatarUrl,
        modifier = Modifier.clearAndSetSemantics {},
    )
}

/** General's translated name, a direct message's other member, or a room's own name. */
@Composable
internal fun conversationTitle(row: ConversationRow): String =
    when (row.conversation.kind) {
        ConversationKind.General -> stringResource(Res.string.chat_general)
        ConversationKind.Direct -> row.partner?.displayName ?: unknownMemberTitle()
        ConversationKind.FamilyRoom, ConversationKind.PrivateRoom -> row.conversation.name.orEmpty()
    }

/** "Someone no longer in the family", for a direct message with nobody known. */
@Composable
private fun unknownMemberTitle(): String = stringResource(Res.string.chat_unknown_member).replaceFirstChar { it.titlecase() }

/**
 * "Jan: text", "You: text", or the text alone from the other member of a direct message. Without text it is the
 * link's label or the file count, and before the first message "No messages yet.".
 */
@Composable
private fun previewText(row: ConversationRow): String {
    val preview = row.preview
    if (preview == null) return stringResource(Res.string.chat_screens_no_messages_yet)
    val link = preview.link
    val body =
        when {
            preview.text.isNotEmpty() -> preview.text
            link != null -> moduleLinkLabel(link)
            else -> pluralStringResource(Res.plurals.chat_files_count, preview.fileCount, preview.fileCount)
        }
    return when {
        preview.authorName == null -> stringResource(Res.string.chat_list_preview_own, body)
        row.conversation.kind == ConversationKind.Direct -> body
        else -> stringResource(Res.string.chat_list_preview, preview.authorName, body)
    }
}

/** Each kind's icon, as the design draws them; a direct message's when its member is unknown. */
internal fun kindIcon(kind: ConversationKind): DrawableResource =
    when (kind) {
        ConversationKind.General -> Res.drawable.ic_house
        ConversationKind.FamilyRoom -> Res.drawable.ic_users
        ConversationKind.PrivateRoom -> Res.drawable.ic_lock
        ConversationKind.Direct -> Res.drawable.ic_user
    }

/**
 * When the latest message came, as the list shows it: "09:15" today, "Yesterday", "Sun" within the week,
 * then "11 Dec", with the year when it isn't this one: short, so the row's words keep their room.
 */
@Composable
internal fun listTime(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val moment = instant.toLocalDateTime(timeZone)
    val today = now.toLocalDateTime(timeZone).date
    val daysAgo = moment.date.daysUntil(today)
    return when {
        daysAgo <= 0 -> {
            clockTime(instant, timeZone)
        }

        daysAgo == 1 -> {
            stringResource(Res.string.chat_messages_yesterday)
        }

        daysAgo < WEEK -> {
            stringResource(shortWeekday(moment.dayOfWeek))
        }

        else -> {
            dayAndMonth(moment.date, today, shortMonth = true)
        }
    }
}

private const val WEEK = 7
