package com.nothomealone.chat.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.RowPreview
import com.nothomealone.chat.data.UNREAD_SHOWN_MAX
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_actions_menu
import com.nothomealone.resources.chat_files_count
import com.nothomealone.resources.chat_general
import com.nothomealone.resources.chat_list_preview
import com.nothomealone.resources.chat_list_preview_own
import com.nothomealone.resources.chat_list_unread
import com.nothomealone.resources.chat_messages_empty
import com.nothomealone.resources.chat_messages_yesterday
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.shell.memberColor
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.datetime.TimeZone
import kotlinx.datetime.daysUntil
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/**
 * A conversation's row (design 7.1): the kind's icon, or the other member's avatar for a direct message;
 * the name, in bold while unread, with the latest message's time; and the latest message with its author,
 * with the unread count. A tap calls [onOpen]; a long-press calls [onLongPress], when given, for its actions.
 */
@Composable
internal fun ConversationListRow(
    row: ConversationRow,
    now: Instant,
    timeZone: TimeZone,
    onOpen: () -> Unit,
    onLongPress: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val conversation = row.conversation
    val unread = conversation.unreadCount > 0
    val unreadText = pluralStringResource(Res.plurals.chat_list_unread, conversation.unreadCount, conversation.unreadCount)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space18)
                .semantics { if (unread) stateDescription = unreadText }
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) colors.accentPressed else colors.card)
                .combinedClickable(
                    interactionSource = interactionSource,
                    indication = null,
                    role = Role.Button,
                    onLongClickLabel = stringResource(Res.string.chat_actions_menu),
                    onLongClick = onLongPress,
                    onClick = onOpen,
                ).padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ConversationIcon(kind = conversation.kind, partner = row.partner)
        Column(modifier = Modifier.weight(1f)) {
            TitleLine(
                title = conversationTitle(row),
                unread = unread,
                time = conversation.lastMessageAt?.let { listTime(it, now, timeZone) },
            )
            PreviewLine(preview = row.preview, unreadCount = conversation.unreadCount)
        }
    }
}

@Composable
private fun TitleLine(
    title: String,
    unread: Boolean,
    time: String?,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = title,
            style = NhaTheme.typography.body,
            fontWeight = if (unread) NhaFontWeight.weightSemibold else NhaFontWeight.weightMedium,
            color = NhaTheme.colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (time != null) Text(text = time, style = NhaTheme.typography.mono, color = NhaTheme.colors.subtleForeground, maxLines = 1)
    }
}

@Composable
private fun PreviewLine(
    preview: RowPreview?,
    unreadCount: Int,
) {
    Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = previewText(preview),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (unreadCount > 0) Count(count = unreadCount, max = UNREAD_SHOWN_MAX)
    }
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

/** "Jan: text", "You: text", the file count for files alone, or "No messages yet." before the first. */
@Composable
private fun previewText(preview: RowPreview?): String {
    if (preview == null) return stringResource(Res.string.chat_messages_empty)
    val body =
        preview.text.ifEmpty { pluralStringResource(Res.plurals.chat_files_count, preview.fileCount, preview.fileCount) }
    return if (preview.authorName == null) {
        stringResource(Res.string.chat_list_preview_own, body)
    } else {
        stringResource(Res.string.chat_list_preview, preview.authorName, body)
    }
}

/** The kind's icon in a tile (`.ico-tile`), General's in the accent; for a direct message, the other member's avatar. */
@Composable
internal fun ConversationIcon(
    kind: ConversationKind,
    partner: ChatMember?,
) {
    when {
        kind == ConversationKind.Direct && partner != null -> {
            Avatar(name = partner.displayName, color = memberColor(partner.colour), size = AvatarSize.Md, photoUrl = partner.avatarUrl)
        }

        else -> {
            IconTile(icon = kindIcon(kind), accent = kind == ConversationKind.General)
        }
    }
}

/** Each kind's icon, as the design draws them; a direct message's when its member is unknown. */
internal fun kindIcon(kind: ConversationKind): DrawableResource =
    when (kind) {
        ConversationKind.General -> Res.drawable.ic_message_circle
        ConversationKind.FamilyRoom -> Res.drawable.ic_users
        ConversationKind.PrivateRoom -> Res.drawable.ic_lock
        ConversationKind.Direct -> Res.drawable.ic_user
    }

/** The design's `.ico-tile`: 40 dp, the neutral tint with its border, or the accent's tint without one. */
@Composable
internal fun IconTile(
    icon: DrawableResource,
    accent: Boolean,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space10)
                .background(if (accent) colors.brandSubtle else colors.neutralSubtle, shape)
                .border(NhaBorderWidth.borderWidth, if (accent) Color.Transparent else colors.neutralBorder, shape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon = icon,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = if (accent) colors.brandSubtleForeground else colors.mutedForeground,
        )
    }
}

/**
 * When the latest message came, as the list shows it: "09:15" today, "Yesterday", "Sun" within the week,
 * then "11 December", with the year when it isn't this one.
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

        moment.year == today.year -> {
            stringResource(Res.string.mobile_notifications_day_and_month, moment.day.toString(), stringResource(monthName(moment.month)))
        }

        else -> {
            stringResource(
                Res.string.mobile_newer_app_date,
                moment.day.toString(),
                stringResource(monthName(moment.month)),
                moment.year.toString(),
            )
        }
    }
}

private const val WEEK = 7
