package com.nothomealone.chat

import com.nothomealone.chat.ChatStates.ANNA
import com.nothomealone.chat.ChatStates.GRANDMA
import com.nothomealone.chat.ChatStates.JAN
import com.nothomealone.chat.ChatStates.OLA
import com.nothomealone.chat.ChatStates.TOMEK
import com.nothomealone.chat.ChatStates.message
import com.nothomealone.chat.data.GroupPosition
import com.nothomealone.chat.data.MessageBlock
import com.nothomealone.chat.data.ReadPosition
import com.nothomealone.chat.data.groupMessages
import com.nothomealone.chat.data.positionIn
import com.nothomealone.chat.data.readsFurther
import com.nothomealone.chat.data.seenByOf
import com.nothomealone.chat.ui.ConversationItem
import com.nothomealone.chat.ui.conversationItems
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlin.time.Instant

/** Grouping a conversation's messages, marking them read and "Seen by" (design 7.2). */
class GroupMessagesTest {
    private val messages =
        listOf(
            message("a1", TOMEK, "Swimming is at 16:30", "2026-12-15T23:58:00Z"),
            message("a2", TOMEK, "Not 17:00", "2026-12-16T00:01:00Z"),
            message("a3", TOMEK, "Can someone take Ola?", "2026-12-16T00:04:00Z"),
            message("a4", TOMEK, "Anyone?", "2026-12-16T00:10:00Z"),
            message("a5", ANNA, "I will", "2026-12-16T00:11:00Z"),
            message("a6", ANNA, "Leaving at 16:00", "2026-12-16T00:12:00Z"),
        )

    private fun groups(blocks: List<MessageBlock>) =
        blocks.map { block ->
            (block as? MessageBlock.Group)?.messages?.map { it.id }
                ?: listOf("new")
        }

    @Test
    fun runsEndAtAnotherAuthorAGapOfMoreThanFiveMinutesAndANewDay() {
        val days = groupMessages(messages, newMessagesFrom = null, timeZone = TimeZone.UTC)

        assertEquals(listOf(LocalDate(2026, 12, 15), LocalDate(2026, 12, 16)), days.map { it.date })
        assertEquals(listOf(listOf("a1")), groups(days[0].blocks))
        assertEquals(listOf(listOf("a2", "a3"), listOf("a4"), listOf("a5", "a6")), groups(days[1].blocks))
    }

    @Test
    fun theDayFollowsTheTimeZone() {
        val days = groupMessages(messages, newMessagesFrom = null, timeZone = TimeZone.of("Europe/Warsaw"))

        assertEquals(listOf(LocalDate(2026, 12, 16)), days.map { it.date })
        assertEquals(listOf(listOf("a1", "a2", "a3"), listOf("a4"), listOf("a5", "a6")), groups(days[0].blocks))
    }

    @Test
    fun newMessagesGoesAboveItsMessageAndSplitsTheRun() {
        val days = groupMessages(messages, newMessagesFrom = "a3", timeZone = TimeZone.UTC)

        assertEquals(listOf(listOf("a2"), listOf("new"), listOf("a3"), listOf("a4"), listOf("a5", "a6")), groups(days[1].blocks))
    }

    @Test
    fun eachMessageKnowsItsPlaceInItsRun() {
        assertEquals(GroupPosition.Single, positionIn(0, 1))
        assertEquals(listOf(GroupPosition.First, GroupPosition.Middle, GroupPosition.Last), (0..2).map { positionIn(it, 3) })
    }

    @Test
    fun theListLaysOutDaysTheLineAndEachMessageWithWhoSawIt() {
        val items = conversationItems(messages, newMessagesFrom = "a5", seenBy = mapOf("a6" to listOf(TOMEK)), timeZone = TimeZone.UTC)

        val keys = items.map { it.key }
        assertEquals(listOf("day-2026-12-15", "a1", "day-2026-12-16", "a2", "a3", "a4", "new-messages", "a5", "a6"), keys)
        val a6 = items.last() as ConversationItem.Item
        assertEquals(GroupPosition.Last, a6.position)
        assertEquals(listOf(TOMEK), a6.seenBy)
    }

    @Test
    fun readingGoesFurtherOnlyPastTheReadPosition() {
        assertFalse(readsFurther(emptyList(), null))
        assertTrue(readsFurther(messages, null))
        assertTrue(readsFurther(messages, "a5"))
        assertFalse(readsFurther(messages, "a6"))
        // Older than every message loaded, as the newest page is always loaded.
        assertTrue(readsFurther(messages, "older"))
    }

    @Test
    fun seenByListsTheActiveOthersAtTheirReadPositionButTheViewerAndTheAuthor() {
        fun read(
            memberId: String,
            messageId: String,
            at: String,
        ) = ReadPosition(memberId, messageId, Instant.parse(at))
        val positions =
            listOf(
                read(JAN, "a6", "2026-12-16T00:14:00Z"),
                read(TOMEK, "a6", "2026-12-16T00:13:00Z"),
                read(ANNA, "a6", "2026-12-16T00:12:00Z"),
                read(OLA, "a4", "2026-12-16T00:10:00Z"),
                // Removed from the family, and a position on no message loaded: shown nowhere.
                read(GRANDMA, "a5", "2026-12-16T00:11:00Z"),
                read(OLA, "gone", "2026-12-16T00:11:00Z"),
            )
        val active = setOf(ANNA, TOMEK, OLA, JAN)

        val seen = seenByOf(messages, positions, viewerId = ANNA, activeMemberIds = active)

        assertEquals(mapOf("a6" to listOf(TOMEK, JAN), "a4" to listOf(OLA)), seen)
        // The author's own message isn't seen by them.
        val ownRead = seenByOf(messages, listOf(read(TOMEK, "a4", "2026-12-16T00:10:00Z")), viewerId = ANNA, activeMemberIds = active)
        assertEquals(emptyMap(), ownRead)
    }
}
