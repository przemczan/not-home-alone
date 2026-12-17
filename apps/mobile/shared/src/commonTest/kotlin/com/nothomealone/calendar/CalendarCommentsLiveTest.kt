package com.nothomealone.calendar

import app.cash.turbine.test
import com.nothomealone.calendar.data.CalendarServer
import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.live.EventMessage
import com.nothomealone.live.Invalidation
import com.nothomealone.live.LiveEvent
import com.nothomealone.live.LiveProtocol
import io.ktor.http.HttpMethod
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs

/**
 * A comment added or deleted elsewhere, as the live socket tells it: [CalendarModuleEntry]'s invalidations, applied
 * to the QueryCache as the live client applies them, load the comments shown again from the server.
 */
class CalendarCommentsLiveTest {
    private val server = CalendarServer()
    private val protocol = LiveProtocol(LiveProtocol.invalidations(listOf(CalendarModuleEntry)))

    private fun receive(type: String) {
        val event = LiveEvent(type, "2026-12-21T12:00:00Z", 1, JsonObject(mapOf("eventId" to JsonPrimitive("e1"))))
        val invalidation = assertIs<Invalidation.Keys>(protocol.receive(EventMessage(event)))
        invalidation.prefixes.forEach(server.queryCache::invalidate)
    }

    private fun commentLoads(): Int =
        server.requests.count { (request, _) -> request.method == HttpMethod.Get && request.url.encodedPath.endsWith("/comments") }

    @Test
    fun aCommentAddedLoadsTheCommentsShownAgain() = loadsAgainOn(CalendarEvents.COMMENT_ADDED)

    @Test
    fun aCommentDeletedLoadsTheCommentsShownAgain() = loadsAgainOn(CalendarEvents.COMMENT_DELETED)

    private fun loadsAgainOn(type: String) =
        runTest {
            server.repository.comments("e1", OCCURRENCE).test {
                assertIs<LoadState.Loading>(awaitItem())
                val first = assertIs<LoadState.Content<List<Comment>>>(awaitItem())
                assertEquals(listOf("c1"), first.data.map { it.id })
                assertEquals(1, commentLoads())

                receive(type)

                val again = assertIs<LoadState.Content<List<Comment>>>(awaitItem())
                assertEquals(listOf("c1"), again.data.map { it.id })
                assertEquals(2, commentLoads())
                assertEquals(OCCURRENCE, server.lastRequest.url.parameters["occurrence"])
            }
        }

    private companion object {
        const val OCCURRENCE = "2026-12-21T18:00"
    }
}
