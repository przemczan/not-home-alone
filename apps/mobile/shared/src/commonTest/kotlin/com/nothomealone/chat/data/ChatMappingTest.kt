package com.nothomealone.chat.data

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.models.ListChatMessages200ResponseMessagesInner
import com.nothomealone.links.ResolvedLink
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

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

    private fun messageWith(link: String): Message =
        ApiClient.JSON_DEFAULT
            .decodeFromString(
                ListChatMessages200ResponseMessagesInner.serializer(),
                """
                {"id":"m1","conversationId":"c1","authorId":"u1","text":"","files":[],"link":$link,
                 "createdAt":"2026-12-16T09:00:00Z","editedAt":null,"deletedAt":null,"replyTo":null,"mentionIds":[],
                 "reactions":[],"pinned":null,
                 "can":{"edit":true,"delete":true,"reply":true,"react":true,"pin":true}}
                """.trimIndent(),
            ).toMessage(origin = "https://home.example")
}
