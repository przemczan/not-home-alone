package com.nothomealone.data.api

import io.ktor.client.HttpClientConfig
import io.ktor.client.call.body
import io.ktor.client.plugins.HttpResponseValidator
import io.ktor.client.statement.HttpResponse
import io.ktor.http.ContentType
import io.ktor.http.Headers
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

val ProblemJson: ContentType = ContentType("application", "problem+json")

/** Turns every answer outside 2xx into an [ApiProblemException]. */
fun HttpClientConfig<*>.installApiProblems() {
    HttpResponseValidator {
        validateResponse { response ->
            if (!response.status.isSuccess()) throw ApiProblemException(response.toApiProblem(), response.headers)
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
