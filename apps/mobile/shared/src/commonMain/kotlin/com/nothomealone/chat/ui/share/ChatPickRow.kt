package com.nothomealone.chat.ui.share

import androidx.compose.runtime.Composable
import com.nothomealone.chat.data.Conversation
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.directMessagePartner
import com.nothomealone.chat.ui.ConversationLead
import com.nothomealone.chat.ui.conversationName
import com.nothomealone.chat.ui.conversationSubtitle
import com.nothomealone.ui.components.PickRow

/** One of [chats] to send something to, with a check while [picked]; [detailed] says who sees a room. */
@Composable
internal fun ChatPickRow(
    conversation: Conversation,
    chats: ChatsToSendTo,
    picked: Boolean,
    onPick: () -> Unit,
    detailed: Boolean = false,
) {
    val partnerId = directMessagePartner(conversation, chats.viewerId)
    PickRow(
        text = conversationName(conversation, chats.members, chats.viewerId),
        supporting = if (detailed && conversation.kind != ConversationKind.Direct) conversationSubtitle(conversation) else null,
        picked = picked,
        onPick = onPick,
        lead = { ConversationLead(conversation.kind, chats.members.firstOrNull { it.id == partnerId }) },
    )
}
