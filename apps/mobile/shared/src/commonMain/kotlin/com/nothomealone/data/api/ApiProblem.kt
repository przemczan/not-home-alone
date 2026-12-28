package com.nothomealone.data.api

import io.ktor.client.HttpClientConfig
import io.ktor.client.call.body
import io.ktor.client.plugins.HttpResponseValidator
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.Headers
import io.ktor.http.HttpStatusCode
import io.ktor.http.isSuccess
import kotlinx.serialization.Serializable

/**
 * The server's `application/problem+json` answer (docs/mobile-app/decisions/0004). Screens branch on
 * [type], never on [title], and show every one of [reasons].
 */
@Serializable
data class ApiProblem(
    val type: String,
    val title: String,
    val status: Int,
    val detail: String? = null,
    val reasons: List<String> = emptyList(),
)

/** Thrown for every answer outside 2xx, with the answer's headers for problems that carry details there. */
class ApiProblemException(
    val problem: ApiProblem,
    val headers: Headers,
) : Exception("${problem.status} ${problem.type}: ${problem.title}")

/** Whether this is the server's 404: what was asked for is gone, or never was the viewer's to see. */
fun Exception?.isNotFound(): Boolean = (this as? ApiProblemException)?.problem?.status == HttpStatusCode.NotFound.value

val ProblemJson: ContentType = ContentType("application", "problem+json")

/** The problem types the app acts on wherever they come from (packages/contracts/src/problem.ts). */
object ProblemTypes {
    /** The API version the app speaks is retired: the app must be updated (docs/mobile-app/decisions/0018). */
    const val API_VERSION_RETIRED = "/problems/api-version-retired"

    /** A write the server marks `recentSignIn` needs the member to confirm it's them first. */
    const val RECENT_SIGN_IN_REQUIRED = "/problems/recent-sign-in-required"

    /** A password, or a second step, wasn't accepted; Confirm it's you answers a wrong password so, signed in still. */
    const val SIGN_IN_FAILED = "/problems/sign-in-failed"

    /** What was asked for is gone or never was. A route an older server lacks answers so too, unlike a proxy's own 404. */
    const val NOT_FOUND = "/problems/not-found"

    /** The member may not do it. */
    const val FORBIDDEN = "/problems/forbidden"

    /** Asked too often: [retryAt] reads when it may be asked again. */
    const val RATE_LIMITED = "/problems/rate-limited"
}

/**
 * Turns every answer outside 2xx into an [ApiProblemException], after [onProblem] has seen it: the hook
 * for problems the whole app reacts to, such as [ProblemTypes.API_VERSION_RETIRED]. The live-updates
 * socket's `101 Switching Protocols` is its success.
 */
fun HttpClientConfig<*>.installApiProblems(onProblem: suspend (ApiProblem) -> Unit = {}) {
    HttpResponseValidator {
        validateResponse { response ->
            if (!response.status.isSuccess() && response.status != HttpStatusCode.SwitchingProtocols) {
                val problem = response.toApiProblem()
                onProblem(problem)
                throw ApiProblemException(problem, response.headers)
            }
        }
    }
}

/**
 * Reads the answer as a problem. An answer that isn't problem+json, such as a proxy's error page,
 * still becomes one, named by its status.
 */
suspend fun HttpResponse.toApiProblem(): ApiProblem {
    val isProblem = headers["Content-Type"]?.let { ContentType.parse(it).match(ProblemJson) } ?: false
    if (isProblem) {
        runCatching { body<ApiProblem>() }.getOrNull()?.let { return it }
    }
    return ApiProblem(type = "about:blank", title = status.description, status = status.value)
}
