package com.nothomealone.notifications.push

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class PushPayloadTest {
    @Test
    fun readsThePayloadTheContractDescribes() {
        val payload = PushPayload.parse(EXAMPLE.encodeToByteArray())

        assertEquals(
            PushPayload(
                v = 1,
                id = "n1",
                namespace = "chat",
                title = "Anna mentioned you",
                body = "Are you coming tonight?",
                link = "/chat/conversations/c1",
                tag = "chat:c1",
            ),
            payload,
        )
    }

    @Test
    fun ignoresFieldsItDoesNotKnow() {
        val payload = PushPayload.parse(EXAMPLE.replace("{", """{"badge":3,"extra":{"a":1},""").encodeToByteArray())

        assertEquals("n1", payload?.id)
    }

    @Test
    fun keepsAnEmptyBody() {
        val payload = PushPayload.parse(EXAMPLE.replace("Are you coming tonight?", "").encodeToByteArray())

        assertEquals("", payload?.body)
    }

    @Test
    fun dropsAPayloadOfAnotherVersion() {
        assertNull(PushPayload.parse(EXAMPLE.replace(""""v":1""", """"v":2""").encodeToByteArray()))
    }

    @Test
    fun dropsAPayloadMissingWhatTheContractRequires() {
        assertNull(PushPayload.parse("""{"v":1,"id":"n1","title":"T","body":"","link":"/x","tag":"t"}""".encodeToByteArray()))
        assertNull(PushPayload.parse(EXAMPLE.replace(""""tag":"chat:c1"""", """"tag":""""").encodeToByteArray()))
        assertNull(PushPayload.parse(EXAMPLE.replace("/chat/conversations/c1", "https://example.com").encodeToByteArray()))
    }

    @Test
    fun dropsWhatIsNotJson() {
        assertNull(PushPayload.parse("not json".encodeToByteArray()))
        assertNull(PushPayload.parse(byteArrayOf(0xC3.toByte(), 0x28)))
    }

    companion object {
        /** A payload as the server's web push channel sends it. */
        const val EXAMPLE =
            """{"v":1,"id":"n1","namespace":"chat","title":"Anna mentioned you","body":"Are you coming tonight?",""" +
                """"link":"/chat/conversations/c1","tag":"chat:c1"}"""
    }
}
