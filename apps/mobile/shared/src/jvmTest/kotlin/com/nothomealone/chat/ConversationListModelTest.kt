package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.data.ChatQueries
import com.nothomealone.chat.data.ConversationKind
import com.nothomealone.chat.data.LastUsedChat
import com.nothomealone.chat.data.RowPreview
import com.nothomealone.chat.data.conversationRowsOf
import com.nothomealone.chat.data.orderConversations
import com.nothomealone.chat.data.otherMembers
import com.nothomealone.chat.data.unreadLabel
import com.nothomealone.chat.ui.sendtochat.SendToChatAction
import com.nothomealone.ui.mentions.mentionToken
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ConversationListModelTest {
    @Test
    fun generalComesFirstThenTheLatestMessage() {
        assertEquals(ChatStates.listOrder, orderConversations(ChatStates.conversations).map { it.id })
    }

    @Test
    fun oneWithoutMessagesGoesByWhenItWasMade() {
        val quiet = ChatStates.conversation("quiet", ConversationKind.FamilyRoom, name = "Quiet", createdAt = "2026-12-14T12:00:00Z")
        val old = ChatStates.conversation("old", ConversationKind.FamilyRoom, name = "Old", createdAt = "2026-01-01T12:00:00Z")

        val order = orderConversations(ChatStates.conversations + quiet + old).map { it.id }

        // Made on Monday, it sits between Tuesday's and Sunday's latest messages; one made in January last.
        val expected = ChatStates.listOrder.take(4) + "quiet" + ChatStates.DM_OLA + ChatStates.DM_JAN + "old"
        assertEquals(expected, order)
    }

    @Test
    fun anUnreadCountShowsAtMost99Plus() {
        assertEquals("1", unreadLabel(1))
        assertEquals("99", unreadLabel(99))
        assertEquals("99+", unreadLabel(100))
        assertEquals("99+", unreadLabel(1_234))
    }

    @Test
    fun theChatTabsBadgeIsTheRepositorysTotal() =
        runTest {
            val repository = FakeChatRepository()
            val entry = ChatModuleEntry(repository, SendToChatAction(repository, flowOf(null), flowOf(true), LastUsedChat()))
            // The design's list: General's 1 and Jan's birthday's 2.
            assertEquals(3, entry.unreadCount.first())

            repository.unreadCountState.value = 150
            assertEquals("99+", unreadLabel(entry.unreadCount.first()))
        }

    @Test
    fun anEditedMessageLoadsThePinsAgainAsTheyShowItWhole() {
        val repository = FakeChatRepository()
        val entry = ChatModuleEntry(repository, SendToChatAction(repository, flowOf(null), flowOf(true), LastUsedChat()))

        val loadedAgain = entry.invalidations.getValue(ChatEvents.MESSAGE_EDITED)

        assertTrue(loadedAgain.containsAll(listOf(ChatQueries.MESSAGES, ChatQueries.PINS)), "$loadedAgain")
    }

    @Test
    fun rowsNameTheAuthorTheViewerAsYouAndMentionsByName() {
        val rows = conversationRowsOf(ChatStates.conversations, ChatStates.members, ANNA, "someone")
        val byId = rows.associateBy { it.conversation.id }

        assertEquals(ChatStates.listOrder, rows.map { it.conversation.id })
        assertEquals(RowPreview("Jan", "@Anna can Kuba come over after school?", 0, null), byId.getValue(ChatStates.GENERAL).preview)
        assertEquals(RowPreview(null, "Yes, the red one. See you at 19:00", 0, null), byId.getValue(ChatStates.DM_TOMEK).preview)
        assertEquals("Tomek", byId.getValue(ChatStates.DM_TOMEK).partner?.displayName)
        assertNull(byId.getValue(ChatStates.PARENTS).partner)
    }

    @Test
    fun rowsShowFilesAloneAndNameTheUnknown() {
        val stranger = "00000000-0000-4000-8000-0000000000ff"
        val conversations =
            listOf(
                ChatStates.directMessage("files", OLA, ChatStates.last(OLA, "", "2026-12-16T09:00:00Z", fileCount = 2)),
                ChatStates.directMessage(
                    "gone",
                    stranger,
                    ChatStates.last(stranger, "Hi ${mentionToken(JAN)}\nthere", "2026-12-16T08:00:00Z"),
                ),
                ChatStates.conversation("new", ConversationKind.FamilyRoom, name = "New"),
            )

        val rows = conversationRowsOf(conversations, ChatStates.members, ANNA, "someone").associateBy { it.conversation.id }

        assertEquals(RowPreview("Ola", "", 2, null), rows.getValue("files").preview)
        assertEquals(RowPreview("someone", "Hi @Jan there", 0, null), rows.getValue("gone").preview)
        assertNull(rows.getValue("gone").partner)
        assertNull(rows.getValue("new").preview)
    }

    @Test
    fun othersAreTheActiveMembersButTheViewerByName() {
        assertEquals(listOf(JAN, OLA, TOMEK), otherMembers(ChatStates.members, ANNA).map { it.id })
        assertEquals(false, otherMembers(ChatStates.members, ANNA).any { it.id == GRANDMA })
    }
}
