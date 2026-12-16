package com.nothomealone.chat

import com.nothomealone.chat.data.MentionQuery
import com.nothomealone.chat.data.MentionRange
import com.nothomealone.chat.data.MentionValue
import com.nothomealone.chat.data.MessageSegment
import com.nothomealone.chat.data.composerValue
import com.nothomealone.chat.data.mentionMatches
import com.nothomealone.chat.data.parseMessageText
import com.nothomealone.chat.data.storedText
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** A message's stored text and the composer's [MentionValue], one into the other (MentionText.kt). */
class MentionTextTest {
    private val anna = "0b8e4c1a-5f2d-4c3b-9a1e-7d6f5e4c3b2a"
    private val tomek = "1c9f5d2b-6a3e-4d4c-8b2f-8e7a6f5d4c3b"
    private val names = mapOf(anna to "Anna Kowalska", tomek to "Tomek")

    @Test
    fun storedTextSplitsIntoTextAndMentions() {
        assertEquals(
            listOf(MessageSegment.Mention(anna), MessageSegment.Text(" and "), MessageSegment.Mention(tomek), MessageSegment.Text("!")),
            parseMessageText("<@$anna> and <@${tomek.uppercase()}>!"),
        )
    }

    @Test
    fun aTokenWithoutAWellFormedIdStaysText() {
        assertEquals(listOf(MessageSegment.Text("hi <@nobody>")), parseMessageText("hi <@nobody>"))
    }

    @Test
    fun storedTextAndComposerValueRoundTrip() {
        val stored = "Can <@$anna> take <@$tomek>?"
        val value = composerValue(stored) { names.getValue(it) }

        assertEquals("Can @Anna Kowalska take @Tomek?", value.text)
        assertEquals(listOf(MentionRange(4, 18, anna), MentionRange(24, 30, tomek)), value.mentions)
        assertEquals(stored, storedText(value))
    }

    @Test
    fun mentionQueryIsTheAtWordBeforeTheCursor() {
        val value = MentionValue("Who's free? @to")

        assertEquals(MentionQuery(start = 12, end = 15, text = "to"), value.mentionQueryAt(15))
        assertNull(MentionValue("mail@to").mentionQueryAt(7), "an @ inside a word is no mention")
        assertNull(MentionValue("@to x").mentionQueryAt(5), "a space ends the query")
    }

    @Test
    fun noQueryInsideAMention() {
        val value = composerValue("<@$tomek>") { names.getValue(it) }

        assertNull(value.mentionQueryAt(3))
    }

    @Test
    fun mentionMatchesTheStartOfAnyWordOfTheName() {
        assertTrue(mentionMatches("Anna Kowalska", "kow"))
        assertTrue(mentionMatches("Anna Kowalska", "AN"))
        assertTrue(mentionMatches("Anna Kowalska", ""))
        assertFalse(mentionMatches("Anna Kowalska", "owal"))
    }

    @Test
    fun backspaceIntoAMentionRemovesItWhole() {
        val typed = MentionValue("Hi @to")
        val (mentioned, cursor) = typed.withMention(typed.mentionQueryAt(6)!!, tomek, "Tomek")
        assertEquals("Hi @Tomek ", mentioned.text)
        assertEquals(10, cursor)
        assertEquals(listOf(MentionRange(3, 9, tomek)), mentioned.mentions)

        // The space after it first, then one letter off the end of the mention.
        val spaceGone = mentioned.edited("Hi @Tomek")
        assertEquals(listOf(MentionRange(3, 9, tomek)), spaceGone.mentions)
        val removed = spaceGone.edited("Hi @Tome")

        assertEquals(MentionValue("Hi "), removed)
    }
}
