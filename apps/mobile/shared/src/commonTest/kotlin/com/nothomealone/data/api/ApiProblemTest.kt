package com.nothomealone.data.api

import io.ktor.client.engine.mock.respond
import io.ktor.client.request.get
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class ApiProblemTest {
    @Test
    fun decodesAProblemJsonAnswer() =
        runTest {
            val client =
                testApiClient {
                    respond(
                        content =
                            """
                            {"type":"https://nothomealone.app/problems/validation","title":"Invalid","status":422,
                             "detail":"Check the fields","reasons":["Name is missing"],"extra":1}
                            """.trimIndent(),
                        status = HttpStatusCode.UnprocessableEntity,
                        headers = problemJsonHeaders,
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.get("/api/v1/items") }

            assertEquals(
                ApiProblem(
                    type = "https://nothomealone.app/problems/validation",
                    title = "Invalid",
                    status = 422,
                    detail = "Check the fields",
                    reasons = listOf("Name is missing"),
                ),
                exception.problem,
            )
        }

    @Test
    fun namesAnAnswerThatIsNotAProblemByItsStatus() =
        runTest {
            val client =
                testApiClient {
                    respond("<html>Bad gateway</html>", HttpStatusCode.BadGateway, headersOf(HttpHeaders.ContentType, "text/html"))
                }

            val exception = assertFailsWith<ApiProblemException> { client.get("/api/v1/items") }

            assertEquals(ApiProblem(type = "about:blank", title = "Bad Gateway", status = 502), exception.problem)
        }

    @Test
    fun keepsTheAnswersHeaders() =
        runTest {
            val client =
                testApiClient {
                    respond(
                        """{"type":"about:blank","title":"Too large","status":413}""",
                        HttpStatusCode.PayloadTooLarge,
                        headersOf(HttpHeaders.ContentType to listOf("application/problem+json"), "Tus-Max-Size" to listOf("100")),
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.get("/api/v1/items") }

            assertEquals("100", exception.headers["Tus-Max-Size"])
        }
}
