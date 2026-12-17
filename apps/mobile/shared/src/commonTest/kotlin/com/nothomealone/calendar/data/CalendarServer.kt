package com.nothomealone.calendar.data

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** A weekly event as the event routes answer it, at its occurrence of 2026-12-21 18:00 in Warsaw. */
const val EVENT_JSON: String =
    """{"id":"e1","occurrence":"2026-12-21T18:00","title":"Swimming","description":"Bring towels","place":"Pool",""" +
        """"category":"sport","private":false,"ownerId":"m1",""" +
        """"participants":[{"memberId":"m1","displayName":"Anna Nowak","removed":false},""" +
        """{"memberId":"m9","displayName":"Ola","removed":true}],""" +
        """"allDay":false,"start":"2026-12-21T18:00","end":"2026-12-21T19:00","timeZone":"Europe/Warsaw",""" +
        """"startsAt":"2026-12-21T17:00:00Z","endsAt":"2026-12-21T18:00:00Z",""" +
        """"repeat":{"unit":"week","interval":1,"weekdays":[1,3],"ends":{"kind":"after","times":10}},""" +
        """"changed":false,"birthYear":null,"createdAt":"2026-12-01T10:00:00Z","updatedAt":"2026-12-01T10:00:00Z"}"""

/** The occurrences of 2026-12-21: a timed event's and a profile birthday. */
const val OCCURRENCES_JSON: String =
    """{"occurrences":[""" +
        """{"kind":"event","eventId":"e1","occurrence":"2026-12-21T18:00","title":"Swimming","place":"Pool",""" +
        """"category":"sport","private":false,"ownerId":"m1","participantIds":["m1","m2"],"repeats":true,""" +
        """"allDay":false,"start":"2026-12-21T18:00","end":"2026-12-21T19:00","timeZone":"Europe/Warsaw",""" +
        """"startsAt":"2026-12-21T17:00:00Z","endsAt":"2026-12-21T18:00:00Z","turns":null},""" +
        """{"kind":"birthday","id":"birthday-m2","memberId":"m2","displayName":"Ola","date":"2026-12-21",""" +
        """"allDay":true,"start":"2026-12-21","end":"2026-12-21","turns":12}""" +
        "]}"

/** A calendar server on a MockEngine: every request in [requests] with its body; [problem] answers the writes. */
class CalendarServer {
    val requests = mutableListOf<Pair<HttpRequestData, String>>()

    /** A problem+json body answered 400 to every write instead of the event, when set. */
    var problem: String? = null

    // Each load a second after the last, so loading again shows as a new state.
    val queryCache =
        QueryCache(
            object : Clock {
                private var now = Instant.parse("2026-12-21T12:00:00Z")

                override fun now(): Instant = now.also { now += 1.seconds }
            },
        )
    private val client =
        testApiClient { request ->
            requests += request to request.body.toByteArray().decodeToString()
            answer(request)
        }
    val repository =
        ApiCalendarRepository(
            queryCache,
            SignedInApi(
                client,
                MutableStateFlow(
                    SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie")),
                ),
            ),
        )

    val lastRequest: HttpRequestData get() = requests.last().first
    val lastBody: String get() = requests.last().second

    private fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        val path = request.url.encodedPath
        val problem = problem
        return when {
            problem != null && request.method != HttpMethod.Get -> respond(problem, HttpStatusCode.BadRequest, problemJsonHeaders)
            path == "/api/v1/calendar/occurrences" -> json(OCCURRENCES_JSON)
            request.method == HttpMethod.Delete -> respond("", HttpStatusCode.NoContent)
            else -> json(EVENT_JSON)
        }
    }

    private fun MockRequestHandleScope.json(body: String): HttpResponseData =
        respond(body, HttpStatusCode.OK, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))
}
