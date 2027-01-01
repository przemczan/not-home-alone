package com.nothomealone.chat.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.ConversationRow
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_kind_direct
import com.nothomealone.resources.chat_kind_family_room
import com.nothomealone.resources.chat_kind_general
import com.nothomealone.resources.chat_members_count
import com.nothomealone.resources.chat_messages_today
import com.nothomealone.resources.chat_messages_yesterday
import com.nothomealone.resources.chat_typing_one
import com.nothomealone.resources.chat_typing_several
import com.nothomealone.resources.chat_typing_two
import com.nothomealone.resources.chat_unknown_member
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.text.shortMonthName
import com.nothomealone.today.monthName
import kotlinx.datetime.LocalDate
import kotlinx.datetime.daysUntil
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

// The words of one conversation's screen, after the web's conversation-header.tsx,
// message-list.tsx and typing-line.tsx.

/** Names a member by id: their display name, or "someone no longer in the family" for one nobody knows. */
@Composable
internal fun rememberNameOf(members: List<Member>): (String) -> String {
    val unknown = stringResource(Res.string.chat_unknown_member)
    return remember(members, unknown) {
        val byId = members.associate { it.id to it.displayName }
        val nameOf: (String) -> String = { memberId -> byId[memberId] ?: unknown }
        nameOf
    }
}

/** The conversation's name, as its row in the list shows it. */
@Composable
internal fun conversationName(
    conversation: Conversation,
    members: List<Member>,
    viewerId: String?,
): String {
    val partner = directMessagePartner(conversation, viewerId)?.let { id -> members.firstOrNull { it.id == id } }
    return conversationTitle(ConversationRow(conversation, partner, preview = null))
}

/** The header's second line, as the web's header: the kind, or a private room's member count. */
@Composable
internal fun conversationSubtitle(conversation: Conversation): String =
    when (conversation.kind) {
        ConversationKind.General -> {
            stringResource(Res.string.chat_kind_general)
        }

        ConversationKind.FamilyRoom -> {
            stringResource(Res.string.chat_kind_family_room)
        }

        ConversationKind.Direct -> {
            stringResource(Res.string.chat_kind_direct)
        }

        ConversationKind.PrivateRoom -> {
            pluralStringResource(
                Res.plurals.chat_members_count,
                conversation.memberIds.size,
                conversation.memberIds.size,
            )
        }
    }

/** A day separator's label: "Today", "Yesterday", then "13 December", with the year when it isn't this one. */
@Composable
internal fun dayLabel(
    date: LocalDate,
    today: LocalDate,
): String =
    when (date.daysUntil(today)) {
        0 -> stringResource(Res.string.chat_messages_today)
        1 -> stringResource(Res.string.chat_messages_yesterday)
        else -> dayAndMonth(date, today)
    }

/** "13 December", or "13 Dec" with a [shortMonth], and with the year when it isn't this one. */
@Composable
internal fun dayAndMonth(
    date: LocalDate,
    today: LocalDate,
    shortMonth: Boolean = false,
): String {
    val month = stringResource(if (shortMonth) shortMonthName(date.month) else monthName(date.month))
    return if (date.year == today.year) {
        stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), month)
    } else {
        stringResource(Res.string.mobile_newer_app_date, date.day.toString(), month, date.year.toString())
    }
}

/** "Ola is typing…", "Ola and Jan are typing…" or, for three or more, "Several people are typing…"; null for nobody. */
@Composable
internal fun typingText(names: List<String>): String? =
    when (names.size) {
        0 -> null
        1 -> stringResource(Res.string.chat_typing_one, names[0])
        2 -> stringResource(Res.string.chat_typing_two, names[0], names[1])
        else -> stringResource(Res.string.chat_typing_several)
    }
