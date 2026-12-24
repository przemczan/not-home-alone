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
import kotlinx.coroutines.flow.update
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/** A weekly event as the event routes answer it, at its occurrence of 2026-12-21 18:00 in Warsaw. */
const val EVENT_JSON: String =
    """{"id":"e1","occurrence":"2026-12-21T18:00","title":"Swimming","description":"Bring towels","place":"Pool","placeLink":null,""" +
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
        """{"kind":"event","eventId":"e1","occurrence":"2026-12-21T18:00","title":"Swimming","place":"Pool","placeLink":null,""" +
        """"category":"sport","private":false,"ownerId":"m1","participantIds":["m1","m2"],"repeats":true,""" +
        """"allDay":false,"start":"2026-12-21T18:00","end":"2026-12-21T19:00","timeZone":"Europe/Warsaw",""" +
        """"startsAt":"2026-12-21T17:00:00Z","endsAt":"2026-12-21T18:00:00Z","turns":null},""" +
        """{"kind":"birthday","id":"birthday-m2","memberId":"m2","displayName":"Ola","date":"2026-12-21",""" +
        """"allDay":true,"start":"2026-12-21","end":"2026-12-21","turns":12}""" +
        "]}"

/** One comment on e1's 2026-12-21 18:00 occurrence, as the comments route lists it. */
const val COMMENTS_JSON: String =
    """{"comments":[{"id":"c1","eventId":"e1","occurrence":"2026-12-21T18:00","authorId":"m1",""" +
        """"body":"Towels <@m2>","createdAt":"2026-12-21T10:00:00Z"}]}"""

/** A phone calendar link just made, the one answer that holds its address. */
const val MADE_FEED_LINK_JSON: String =
    """{"url":"https://home.example/api/v1/calendar/feed/abcdefghijkl_secret.ics",""" +
        """"webcalUrl":"webcal://home.example/api/v1/calendar/feed/abcdefghijkl_secret.ics",""" +
        """"onlyTakingPart":true,"createdAt":"2026-12-21T12:00:00Z"}"""

/** Two upcoming birthdays: a profile's and a Birthday event's. */
const val BIRTHDAYS_JSON: String =
    """{"birthdays":[""" +
        """{"source":"profile","id":"birthday-m2","memberId":"m2","displayName":"Ola","date":"2026-12-24","turns":12},""" +
        """{"source":"event","eventId":"e7","occurrence":"2026-12-26T00:00","title":"Grandma","date":"2026-12-26","turns":null}""" +
        "]}"

/** The member's default reminders: timed and all-day set, birthdays none. */
const val REMINDER_SETTINGS_JSON: String =
    """{"timed":{"minutesBefore":30},"allDay":{"daysBefore":1,"time":"09:00"},"birthdays":null}"""

/** An all-day event's reminders: one of their own, which is also what they get. */
const val MY_REMINDERS_JSON: String =
    """{"own":[{"daysBefore":2,"time":"08:30"}],"kind":"allDay",""" +
        """"effective":{"source":"own","choices":[{"daysBefore":2,"time":"08:30"}]}}"""

/** A comment just added. */
const val ADDED_COMMENT_JSON: String =
    """{"id":"c2","eventId":"e1","occurrence":"2026-12-21T18:00","authorId":"m1",""" +
        """"body":"Thanks","createdAt":"2026-12-21T11:00:00Z"}"""

/** The feed link as setting who it shows answers it. */
const val SET_FEED_LINK_JSON: String = """{"onlyTakingPart":true,"createdAt":"2026-12-21T12:00:00Z","lastFetchedAt":null}"""

/** One event found, which repeats and is at its next occurrence, of two in all. */
const val FOUND_EVENTS_JSON: String =
    """{"occurrences":[{"kind":"event","eventId":"e1","occurrence":"2027-01-04T18:00","title":"Swimming","place":"Aquapark",""" +
        """"placeLink":null,"category":"sport","private":false,"ownerId":"m1","participantIds":["m2"],"repeats":true,""" +
        """"allDay":false,"start":"2027-01-04T18:00","end":"2027-01-04T19:00","timeZone":"Europe/Warsaw",""" +
        """"startsAt":"2027-01-04T17:00:00Z","endsAt":"2027-01-04T18:00:00Z","turns":null}],"total":2,"nextCursor":"next"}"""

/** The occurrences with outside events: a timed one and an all-day one. */
const val OUTSIDE_OCCURRENCES_JSON: String =
    """{"occurrences":[""" +
        """{"kind":"outside","id":"o1","calendarId":"school","title":"Parents' evening","place":"Hall","description":"Room 12",""" +
        """"allDay":false,"start":"2026-12-21T17:00","end":"2026-12-21T18:00","timeZone":"Europe/Warsaw",""" +
        """"startsAt":"2026-12-21T16:00:00Z","endsAt":"2026-12-21T17:00:00Z"},""" +
        """{"kind":"outside","id":"o2","calendarId":"school","title":"","place":"","description":"",""" +
        """"allDay":true,"start":"2026-12-23","end":"2026-12-31","timeZone":null,"startsAt":null,"endsAt":null}""" +
        "]}"

/** An outside calendar as its routes answer it, whose last refresh failed with [error]. */
fun outsideCalendarJson(error: String = "not-found"): String =
    """{"id":"school","name":"School","colour":"teal","private":false,"hidden":false,""" +
        """"owner":{"memberId":"m1","displayName":"Anna Nowak","removed":false},""" +
        """"lastUpdatedAt":"2026-12-21T10:00:00Z","error":"$error","skippedEvents":3,"refreshing":false}"""

/** A calendar server on a MockEngine: every request in [requests] with its body; [problem] answers the writes. */
class CalendarServer {
    private val asked = MutableStateFlow(emptyList<Pair<HttpRequestData, String>>())
    val requests: List<Pair<HttpRequestData, String>> get() = asked.value

    /** A problem+json body answered 400 to every write instead of the event, when set. */
    var problem: String? = null

    /** What the member's reminders route answers, [MY_REMINDERS_JSON] unless a test changes it. */
    var myReminders: String = MY_REMINDERS_JSON

    /** What the event routes answer, [EVENT_JSON] unless a test changes it. */
    var eventJson: String = EVENT_JSON

    /** What the occurrences route answers, [OCCURRENCES_JSON] unless a test changes it. */
    var occurrencesJson: String = OCCURRENCES_JSON

    /** Why the outside calendar's last refresh failed. */
    var outsideCalendarError: String = "not-found"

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
            val body = request.body.toByteArray().decodeToString()
            asked.update { it + (request to body) }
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
            problem != null && request.method != HttpMethod.Get -> {
                respond(problem, HttpStatusCode.BadRequest, problemJsonHeaders)
            }

            path == "/api/v1/calendar/occurrences" -> {
                json(occurrencesJson)
            }

            path == "/api/v1/calendar/search" -> {
                json(FOUND_EVENTS_JSON)
            }

            path == "/api/v1/calendar/feed-link" && request.method == HttpMethod.Post -> {
                json(MADE_FEED_LINK_JSON)
            }

            path == "/api/v1/calendar/birthdays" -> {
                json(BIRTHDAYS_JSON)
            }

            path == "/api/v1/calendar/reminder-settings" -> {
                json(REMINDER_SETTINGS_JSON)
            }

            path.endsWith("/my-reminders") -> {
                json(myReminders)
            }

            path == "/api/v1/calendar/feed-link" && request.method == HttpMethod.Get -> {
                json("""{"link":null}""")
            }

            path == "/api/v1/calendar/feed-link" && request.method == HttpMethod.Patch -> {
                json(SET_FEED_LINK_JSON)
            }

            path.endsWith("/comments") && request.method == HttpMethod.Post -> {
                json(ADDED_COMMENT_JSON, HttpStatusCode.Created)
            }

            path.endsWith("/comments") && request.method == HttpMethod.Get -> {
                json(COMMENTS_JSON)
            }

            path == "/api/v1/calendar/outside-calendars" && request.method == HttpMethod.Get -> {
                json("""{"calendars":[${outsideCalendarJson(outsideCalendarError)}]}""")
            }

            path.startsWith("/api/v1/calendar/outside-calendars") && request.method != HttpMethod.Delete -> {
                json(outsideCalendarJson(outsideCalendarError))
            }

            request.method == HttpMethod.Delete -> {
                respond("", HttpStatusCode.NoContent)
            }

            else -> {
                json(eventJson)
            }
        }
    }

    private fun MockRequestHandleScope.json(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ): HttpResponseData = respond(body, status, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))
}
