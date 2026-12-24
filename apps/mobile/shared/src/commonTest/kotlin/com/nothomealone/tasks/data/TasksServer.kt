package com.nothomealone.tasks.data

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

/** A task as the task routes answer it, with [id]: Anna's, due 2026-12-21 at 18:00, weekly, with a ticked step. */
fun taskJson(
    id: String = "t1",
    status: String = "open",
): String =
    """{"id":"$id","title":"Take the bins out","description":"Both bins","category":"cleaning","priority":"high",""" +
        """"assigneeId":"m1","private":false,"ownerId":"m2","dueDate":"2026-12-21","dueTime":"18:00","points":5,""" +
        """"status":"$status","doneBy":null,"doneAt":null,"pointsMemberId":null,"pointsAdded":0,""" +
        """"approvedBy":null,"approvedAt":null,"sentBack":null,"createdAt":"2026-12-01T10:00:00Z",""" +
        """"checklist":[{"id":"s1","text":"Paper","ticked":true},{"id":"s2","text":"Glass","ticked":false}],""" +
        """"repeat":{"unit":"week","interval":1,"weekdays":[1],"ends":{"kind":"never"}},"seriesId":"series-1"}"""

/** A tasks server on a MockEngine: every request in [requests] with its body; [problem] answers the writes. */
class TasksServer {
    private val asked = MutableStateFlow(emptyList<Pair<HttpRequestData, String>>())
    val requests: List<Pair<HttpRequestData, String>> get() = asked.value

    /** A problem+json body answered 400 to every write instead of the task, when set. */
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
            val body = request.body.toByteArray().decodeToString()
            asked.update { it + (request to body) }
            answer(request)
        }
    val repository =
        ApiTasksRepository(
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
        val method = request.method
        // Unmarking done and unticking answer the task; deleting a task or a comment, nothing.
        val deletes = method == HttpMethod.Delete && !path.endsWith("/done") && !path.endsWith("/ticked")
        return when {
            problem != null && method != HttpMethod.Get -> respond(problem, HttpStatusCode.BadRequest, problemJsonHeaders)
            path == "/api/v1/tasks" && method == HttpMethod.Get -> json(list(request))
            path == "/api/v1/tasks/reminder-setting" -> json("""{"dayTime":"07:30","minutesBefore":15}""")
            path == "/api/v1/tasks/assignees" -> json("""{"assignees":[{"memberId":"m1","displayName":"Anna Nowak"}]}""")
            deletes -> respond("", HttpStatusCode.NoContent)
            path.endsWith("/comments") && method == HttpMethod.Post -> json(COMMENT_JSON, HttpStatusCode.Created)
            path.endsWith("/comments") -> json("""{"comments":[$COMMENT_JSON]}""")
            path.endsWith("/done") && method == HttpMethod.Put -> json(taskJson(status = "done").withField(""""nextTaskId":"t2""""))
            path.endsWith("/done") -> json(taskJson().withField(""""nextTask":"removed""""))
            else -> json(taskJson())
        }
    }

    /** Completed answers two pages, `t1`, `t2` and then `t3`; the open views every task at once. */
    private fun list(request: HttpRequestData): String {
        val query = request.url.parameters
        return when {
            query["view"] != "completed" -> """{"tasks":[${taskJson("t1")},${taskJson("t2")}],"nextCursor":null}"""
            query["cursor"] == null -> """{"tasks":[${taskJson("t1", "done")},${taskJson("t2", "done")}],"nextCursor":"page-2"}"""
            else -> """{"tasks":[${taskJson("t3", "done")}],"nextCursor":null}"""
        }
    }

    /** The JSON object with [field] added at its end. */
    private fun String.withField(field: String): String = dropLast(1) + ",$field}"

    private fun MockRequestHandleScope.json(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ): HttpResponseData = respond(body, status, headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()))

    private companion object {
        const val COMMENT_JSON: String =
            """{"id":"c1","taskId":"t1","authorId":"m2","body":"Done <@m1>?","createdAt":"2026-12-20T10:00:00Z"}"""
    }
}
