package com.nothomealone.notifications

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.QueryCache
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlin.time.Clock

/** A notification as `GET /api/v1/notifications` answers it. */
fun notificationJson(
    id: String,
    createdAt: String,
    titleKey: String = "backups-work-again.title",
    bodyKey: String? = "backups-work-again.body",
    namespace: String = "notifications",
    params: String = "{}",
    link: String? = null,
    readAt: String? = null,
): String =
    """{"id":"$id","type":"backups-work-again","moduleKey":null,"itemId":null,"namespace":"$namespace",""" +
        """"titleKey":"$titleKey","bodyKey":${bodyKey.jsonOrNull()},"params":$params,"link":${link.jsonOrNull()},""" +
        """"createdAt":"$createdAt","readAt":${readAt.jsonOrNull()}}"""

fun pageJson(
    notifications: List<String>,
    nextCursor: String? = null,
): String = """{"notifications":[${notifications.joinToString(",")}],"nextCursor":${nextCursor.jsonOrNull()}}"""

private fun String?.jsonOrNull(): String = this?.let { "\"$it\"" } ?: "null"

/**
 * A server of notifications on a MockEngine: [pages] by cursor (null for the first), every request in
 * [requests] with its body until [forgetRequests], and the cursors in [failingCursors] answering 500.
 */
class NotificationsServer(
    var pages: Map<String?, String>,
    var unreadCount: Int = 0,
    clock: Clock = Clock.System,
) {
    // The client answers on its own thread while a test may be reading: each read takes a snapshot.
    private val asked = MutableStateFlow(emptyList<Pair<HttpRequestData, String>>())
    val requests: List<Pair<HttpRequestData, String>> get() = asked.value
    val failingCursors = mutableSetOf<String?>()

    /** Whether marking read answers 500. */
    var marksFail = false

    /** Whether every request waits for an answer that never comes. */
    var silent = false
    val queryCache = QueryCache(clock)
    private val client =
        testApiClient { request ->
            asked.update { it + (request to request.body.toByteArray().decodeToString()) }
            if (silent) awaitCancellation()
            answer(request)
        }
    val repository =
        NotificationsRepository(
            queryCache,
            SignedInApi(
                client,
                MutableStateFlow(
                    SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie")),
                ),
            ),
        )

    /** The cursors of the list's GETs, in order. */
    val listCursors: List<String?>
        get() =
            requests
                .filter { (request) -> request.method == HttpMethod.Get && request.url.encodedPath == "/api/v1/notifications" }
                .map { (request) -> request.url.parameters["cursor"] }

    fun forgetRequests() {
        asked.value = emptyList()
    }

    private fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        val path = request.url.encodedPath
        return when {
            path == "/api/v1/notifications" && request.method == HttpMethod.Get -> {
                val cursor = request.url.parameters["cursor"]
                if (cursor in
                    failingCursors
                ) {
                    respond("", HttpStatusCode.InternalServerError)
                } else {
                    json(pages[cursor] ?: pageJson(emptyList()))
                }
            }

            path == "/api/v1/notifications/unread-count" -> {
                json("""{"count":$unreadCount}""")
            }

            marksFail && request.method != HttpMethod.Get -> {
                respond("", HttpStatusCode.InternalServerError)
            }

            else -> {
                respond("", HttpStatusCode.NoContent)
            }
        }
    }

    private fun MockRequestHandleScope.json(body: String): HttpResponseData =
        respond(body, HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))
}
