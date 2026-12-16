package com.nothomealone.notifications

import app.cash.turbine.ReceiveTurbine
import app.cash.turbine.test
import com.nothomealone.data.cache.LoadState
import io.ktor.http.HttpMethod
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Instant

class NotificationsRepositoryTest {
    private val server =
        NotificationsServer(
            pages =
                mapOf(
                    null to
                        pageJson(
                            listOf(notificationJson("n3", "2026-12-16T09:12:00Z"), notificationJson("n2", "2026-12-16T08:00:00Z")),
                            "c1",
                        ),
                    "c1" to pageJson(listOf(notificationJson("n1", "2026-12-14T08:00:00Z", readAt = "2026-12-14T09:00:00Z")), "c2"),
                    "c2" to pageJson(listOf(notificationJson("n0", "2026-12-01T08:00:00Z"))),
                ),
            unreadCount = 2,
        )
    private val repository = server.repository

    @Test
    fun aPageIsReadWithItsNotificationsAndTheNextCursor() =
        runTest {
            val page = repository.page(null)

            assertEquals(listOf("n3", "n2"), page.notifications.map { it.id })
            assertEquals("c1", page.nextCursor)
            val first = page.notifications.first()
            assertEquals("backups-work-again.title", first.titleKey)
            assertEquals(Instant.parse("2026-12-16T09:12:00Z"), first.createdAt)
            assertEquals(null, first.readAt)
        }

    @Test
    fun paramsKeepTheirStringsAndNumbers() =
        runTest {
            server.pages =
                mapOf(null to pageJson(listOf(notificationJson("n1", "2026-12-16T09:12:00Z", params = """{"name":"Ola","count":3}"""))))

            val params =
                repository
                    .page(null)
                    .notifications
                    .single()
                    .params

            // The generated client reads a number param as its JSON text, which the texts format as a number.
            assertEquals(mapOf("name" to "Ola", "count" to "3"), params)
        }

    @Test
    fun loadingPagesFollowsTheCursorsAndStopsAfterTheLast() =
        runTest {
            val list = repository.loadPages(5)

            assertEquals(listOf("n3", "n2", "n1", "n0"), list.notifications.map { it.id })
            assertEquals(listOf(null, "c1", "c2"), server.listCursors)
            assertFalse(list.hasOlder)
            assertFalse(list.olderFailed)
        }

    @Test
    fun anOlderPageThatFailsEndsTheListWithWhatLoaded() =
        runTest {
            server.failingCursors += "c1"

            val list = repository.loadPages(2)

            assertEquals(listOf("n3", "n2"), list.notifications.map { it.id })
            assertEquals("c1", list.nextCursor)
            assertTrue(list.olderFailed)
        }

    @Test
    fun theListLoadsAsManyPagesAsAskedAndAgainAfterAMark() =
        runTest {
            var pages = 1
            repository.list { pages }.test {
                assertEquals(LoadState.Loading, awaitItem())
                assertEquals(2, awaitContent().notifications.size)

                pages = 2
                repository.refreshList()
                assertEquals(3, awaitContent().notifications.size)

                server.requests.clear()
                server.pages +=
                    null to pageJson(listOf(notificationJson("n3", "2026-12-16T09:12:00Z", readAt = "2026-12-16T10:00:00Z")), "c1")
                repository.markRead("n3")
                assertEquals(2, awaitContent().notifications.size)
                assertEquals(listOf(null, "c1"), server.listCursors)
            }
        }

    @Test
    fun markingOneReadPostsToItsReadPath() =
        runTest {
            repository.markRead("n3")

            val (request) = server.requests.single()
            assertEquals(HttpMethod.Put, request.method)
            assertEquals("/api/v1/notifications/n3/read", request.url.encodedPath)
        }

    @Test
    fun markingAllReadSendsTheNewestShownAsUntilAndLoadsTheCountAgain() =
        runTest {
            repository.count.test {
                assertEquals(0, awaitItem())
                assertEquals(2, awaitItem())
                server.unreadCount = 0

                repository.markAllRead(Instant.parse("2026-12-16T09:12:00Z"))

                assertEquals(0, awaitItem())
            }
            val (request, body) = server.requests.single { (request) -> request.url.encodedPath == "/api/v1/notifications/read" }
            assertEquals(HttpMethod.Put, request.method)
            assertEquals("""{"until":"2026-12-16T09:12:00Z"}""", body.filterNot(Char::isWhitespace))
        }
}

private suspend fun ReceiveTurbine<LoadState<NotificationList>>.awaitContent(): NotificationList {
    val state = awaitItem()
    return assertIs<LoadState.Content<NotificationList>>(state).data
}
