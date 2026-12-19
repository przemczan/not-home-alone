package com.nothomealone.data.api

import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.respondOk
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class ApiHttpClientTest {
    @Test
    fun namesTheAppAndThePhoneInEveryRequest() =
        runTest {
            var userAgent: String? = null
            val client =
                testApiClient { request ->
                    userAgent = request.headers[HttpHeaders.UserAgent]
                    respondOk()
                }

            client.get("/api/v1/items")

            assertEquals("NotHomeAlone/0.1.0 (Android 17; Google Pixel 9)", userAgent)
        }

    @Test
    fun addsTheBearerToken() =
        runTest {
            var authorization: String? = null
            val client =
                testApiClient(token = "token-1") { request ->
                    authorization = request.headers[HttpHeaders.Authorization]
                    respondOk()
                }

            client.get("/api/v1/items")

            assertEquals("Bearer token-1", authorization)
        }

    @Test
    fun sendsNoAuthorizationWhenSignedOut() =
        runTest {
            var hadAuthorization = true
            val client =
                testApiClient(token = null) { request ->
                    hadAuthorization = HttpHeaders.Authorization in request.headers
                    respondOk()
                }

            client.get("/api/v1/items")

            assertEquals(false, hadAuthorization)
        }

    @Test
    fun callsOnUnauthorizedOnA401() =
        runTest {
            var unauthorizedCalls = 0
            val client =
                testApiClient(onUnauthorized = { unauthorizedCalls++ }) {
                    respond(
                        """{"type":"about:blank","title":"Unauthorized","status":401}""",
                        HttpStatusCode.Unauthorized,
                        problemJsonHeaders,
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.get("/api/v1/items") }

            assertEquals(401, exception.problem.status)
            assertEquals(1, unauthorizedCalls)
        }

    @Test
    fun aWrongPasswordToConfirmItsYouKeepsTheSession() =
        runTest {
            var unauthorizedCalls = 0
            val client =
                testApiClient(onUnauthorized = { unauthorizedCalls++ }) {
                    respond(
                        """{"type":"/problems/sign-in-failed","title":"Sign-in failed","status":401}""",
                        HttpStatusCode.Unauthorized,
                        problemJsonHeaders,
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.post("/api/v1/session/confirm") }

            assertEquals("/problems/sign-in-failed", exception.problem.type)
            assertEquals(0, unauthorizedCalls)
        }

    @Test
    fun aRefusedPasskeyToConfirmItsYouKeepsTheSession() =
        runTest {
            var unauthorizedCalls = 0
            val client =
                testApiClient(onUnauthorized = { unauthorizedCalls++ }) {
                    respond(
                        """{"type":"/problems/sign-in-failed","title":"Sign-in failed","status":401}""",
                        HttpStatusCode.Unauthorized,
                        problemJsonHeaders,
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.post("/api/v1/session/confirm/passkey") }

            assertEquals("/problems/sign-in-failed", exception.problem.type)
            assertEquals(0, unauthorizedCalls)
        }

    @Test
    fun aSessionEndedElsewhereSignsOutFromConfirmItsYouToo() =
        runTest {
            var unauthorizedCalls = 0
            val client =
                testApiClient(onUnauthorized = { unauthorizedCalls++ }) {
                    respond(
                        """{"type":"/problems/sign-in-required","title":"Sign in","status":401}""",
                        HttpStatusCode.Unauthorized,
                        problemJsonHeaders,
                    )
                }

            val exception = assertFailsWith<ApiProblemException> { client.post("/api/v1/session/confirm") }

            assertEquals("/problems/sign-in-required", exception.problem.type)
            assertEquals(1, unauthorizedCalls)
        }

    @Test
    fun leavesOtherFailuresToTheCaller() =
        runTest {
            var unauthorizedCalls = 0
            val client =
                testApiClient(onUnauthorized = { unauthorizedCalls++ }) {
                    respond("""{"type":"about:blank","title":"Forbidden","status":403}""", HttpStatusCode.Forbidden, problemJsonHeaders)
                }

            val exception = assertFailsWith<ApiProblemException> { client.get("/api/v1/items") }

            assertEquals(0, unauthorizedCalls)
            assertNull(exception.problem.detail)
        }
}
