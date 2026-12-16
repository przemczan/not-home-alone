package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.GENERAL
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.data.ConversationMessages
import com.nothomealone.chat.ui.ConversationUiState
import com.nothomealone.data.cache.LoadState

/** General as on design 7.2, seen by Anna: Jan's mention of her unread, under "New messages". */
object ConversationFixture {
    val general = ChatStates.general().copy(lastReadMessageId = "g5", firstUnreadMessageId = "g6")

    fun uiState(typing: List<String> = listOf(OLA)) =
        ConversationUiState(
            conversation = LoadState.Content(general, LOADED_AT),
            messages = LoadState.Content(ConversationMessages(ChatStates.generalMessages, hasOlder = false), LOADED_AT),
            pins = ChatStates.pins.getValue(GENERAL),
            readPositions = ChatStates.readPositions.getValue(GENERAL),
            members = ChatStates.members,
            viewerId = ChatStates.ANNA,
            typing = typing,
            newMessagesFrom = "g6",
            anchorFixed = true,
        )
}
