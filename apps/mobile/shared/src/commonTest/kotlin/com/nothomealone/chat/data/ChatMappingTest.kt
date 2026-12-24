package com.nothomealone.chat.data

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.models.ListChatFiles200Response
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInner
import com.nothomealone.links.ResolvedLink
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ChatMappingTest {
    @Test
    fun anAvailableLinkKeepsItsItemTitleAndPath() {
        val link = """{"state":"available","module":"notes","itemId":"n1","title":"Pool bag checklist","path":"/notes/n1"}"""

        assertEquals(ResolvedLink.Available("notes", "n1", "Pool bag checklist", "/notes/n1"), messageWith(link).link)
    }

    @Test
    fun aSwitchedOffAndANotAvailableLinkKeepOnlyTheirModule() {
        assertEquals(ResolvedLink.SwitchedOff("shopping-list"), messageWith("""{"state":"switched-off","module":"shopping-list"}""").link)
        assertEquals(ResolvedLink.NotAvailable("notes"), messageWith("""{"state":"not-available","module":"notes"}""").link)
    }

    @Test
    fun anAvailableLinkOutsideTheAppIsNotAvailable() {
        val link = """{"state":"available","module":"notes","itemId":"n1","title":"Pool bag checklist","path":"https://example.com/n1"}"""

        assertEquals(ResolvedLink.NotAvailable("notes"), messageWith(link).link)
    }

    @Test
    fun aMessageWithALinkAloneHasNoText() {
        val message = messageWith("""{"state":"not-available","module":"notes"}""")

        assertEquals("", message.text)
        assertNull(messageWith("null").link)
    }

    @Test
    fun aFoundFileKeepsItsMessageAndGetsWholeAddresses() {
        val page =
            ApiClient.JSON_DEFAULT
                .decodeFromString(
                    ListChatFiles200Response.serializer(),
                    """
                    {"files":[{"file":{"id":"f1","name":"Garage.pdf","mediaType":"application/pdf","size":1200,"kind":"file",
                      "url":"/files/f1","thumbnailUrl":null,"displayUrl":null,"width":null,"height":null},
                      "messageId":"m1","authorId":"u1","createdAt":"2026-12-16T09:00:00Z"}],
                     "total":51,"nextCursor":"next"}
                    """.trimIndent(),
                ).toConversationFiles(origin = "https://home.example")

        val found = page.files.single()
        assertEquals("m1", found.messageId)
        assertEquals("https://home.example/files/f1", found.file.url)
        assertEquals(MessageFileKind.File, found.file.kind)
        assertEquals(51, page.total)
        assertEquals("next", page.nextCursor)
    }

    @Test
    fun aPollKeepsItsVotersClosingAndRights() {
        val poll = messageWith(poll = pollJson("days-with-times", "2026-12-26T18:00", "2026-12-27T17:00")).poll!!

        assertEquals(PollKind.DaysWithTimes, poll.kind)
        assertEquals(PollChoice.DayAndTime(LocalDateTime(2026, 12, 26, 18, 0)), poll.options.first().choice)
        assertEquals(listOf("u1", "u2"), poll.options.first().memberIds)
        assertTrue(poll.closed)
        assertEquals(PollCan(vote = false, close = true), poll.can)
    }

    @Test
    fun aPollOfDaysOrTextReadsItsOptionsByItsKind() {
        val days = messageWith(poll = pollJson("days", "2026-12-28", "2027-01-02")).poll!!
        val text = messageWith(poll = pollJson("text", "2026-12-28", "Pizza")).poll!!

        assertEquals(PollChoice.Day(LocalDate(2027, 1, 2)), days.options.last().choice)
        assertEquals(PollChoice.Words("2026-12-28"), text.options.first().choice)
    }

    @Test
    fun aNewPollWritesItsDaysAsTheServerReadsThem() {
        val times =
            listOf(PollChoice.DayAndTime(LocalDateTime(2026, 12, 26, 18, 0)), PollChoice.DayAndTime(LocalDateTime(2027, 1, 2, 9, 5)))

        val posted = NewPoll("When?", PollKind.DaysWithTimes, several = true, options = times).toApi()

        assertEquals("days-with-times", posted.kind.value)
        assertEquals(listOf("2026-12-26T18:00", "2027-01-02T09:05"), posted.options)
    }

    private fun pollJson(
        kind: String,
        first: String,
        second: String,
    ) = """
        {"kind":"$kind","several":true,"closed":{"by":"u1","at":"2026-12-17T09:00:00Z"},"can":{"vote":false,"close":true},
         "options":[{"id":"o1","value":"$first","memberIds":["u1","u2"]},{"id":"o2","value":"$second","memberIds":[]}]}
        """.trimIndent()

    private fun messageWith(
        link: String = "null",
        poll: String = "null",
    ): Message =
        ApiClient.JSON_DEFAULT
            .decodeFromString(
                ListChatMessages200ResponseMessagesInner.serializer(),
                """
                {"id":"m1","conversationId":"c1","authorId":"u1","text":"","files":[],"link":$link,
                 "createdAt":"2026-12-16T09:00:00Z","editedAt":null,"deletedAt":null,"replyTo":null,"mentionIds":[],
                 "reactions":[],"pinned":null,"poll":$poll,
                 "can":{"edit":true,"delete":true,"reply":true,"react":true,"pin":true}}
                """.trimIndent(),
            ).toMessage(origin = "https://home.example")
}
