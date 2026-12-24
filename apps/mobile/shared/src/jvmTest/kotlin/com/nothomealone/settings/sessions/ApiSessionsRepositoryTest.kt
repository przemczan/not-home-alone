package com.nothomealone.settings.sessions

import app.cash.turbine.test
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.profile.SignedInFixture
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.time.Instant

class ApiSessionsRepositoryTest {
    private val directory = Files.createTempDirectory("api-sessions-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val sessionsJson =
        """
        {"sessions":[
          {"id":"s-phone","current":true,"client":"app","sharedDevice":false,
           "userAgent":"NotHomeAlone/0.1.0 (Android 16; Pixel 8)","ip":"83.24.115.8",
           "signedInAt":"2026-12-12T08:30:00.000Z","lastUsedAt":"2026-12-16T10:00:00.000Z","endsAt":"2027-01-15T10:00:00.000Z"},
          {"id":"s-laptop","current":false,"client":"browser","sharedDevice":true,"userAgent":null,"ip":null,
           "signedInAt":"2026-11-02T18:00:00.000Z","lastUsedAt":"2026-12-14T20:10:00.000Z","endsAt":"2026-12-14T21:10:00.000Z"}
        ]}
        """.trimIndent()

    private suspend fun TestScope.repository(fixture: SignedInFixture): ApiSessionsRepository {
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/account/sessions" -> {
                    respond(sessionsJson, headers = fixture.jsonHeaders)
                }

                "DELETE /api/v1/account/sessions/s-laptop", "DELETE /api/v1/account/sessions" -> {
                    respond("", HttpStatusCode.NoContent)
                }

                else -> {
                    respond(
                        """{"type":"/problems/not-found","title":"Not found","status":404}""",
                        HttpStatusCode.NotFound,
                        headersOf(HttpHeaders.ContentType, "application/problem+json"),
                    )
                }
            }
        }
        fixture.signIn()
        return ApiSessionsRepository(QueryCache(), SignedInApi(fixture.client, fixture.auth.session))
    }

    @Test
    fun loadsTheSessions() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            repository.sessions.test {
                assertEquals(LoadState.Loading, awaitItem())
                val sessions = assertIs<LoadState.Content<List<OwnSession>>>(awaitItem()).data
                assertEquals(
                    listOf(
                        OwnSession(
                            id = "s-phone",
                            current = true,
                            app = true,
                            sharedDevice = false,
                            userAgent = "NotHomeAlone/0.1.0 (Android 16; Pixel 8)",
                            ip = "83.24.115.8",
                            signedInAt = Instant.parse("2026-12-12T08:30:00Z"),
                            lastUsedAt = Instant.parse("2026-12-16T10:00:00Z"),
                            endsAt = Instant.parse("2027-01-15T10:00:00Z"),
                        ),
                        OwnSession(
                            id = "s-laptop",
                            current = false,
                            app = false,
                            sharedDevice = true,
                            userAgent = null,
                            ip = null,
                            signedInAt = Instant.parse("2026-11-02T18:00:00Z"),
                            lastUsedAt = Instant.parse("2026-12-14T20:10:00Z"),
                            endsAt = Instant.parse("2026-12-14T21:10:00Z"),
                        ),
                    ),
                    sessions,
                )
            }
        }

    @Test
    fun endingASessionLoadsTheListAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.sessions.test {
                skipItems(2)
                repository.endSession("s-laptop")

                assertIs<LoadState.Content<List<OwnSession>>>(awaitItem())
            }
            assertEquals(
                listOf("GET /api/v1/account/sessions", "DELETE /api/v1/account/sessions/s-laptop", "GET /api/v1/account/sessions"),
                fixture.requests.map { "${it.method} ${it.path}" },
            )
        }

    @Test
    fun aSessionAlreadyEndedIsTheNotFoundProblem() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            val refused = assertFailsWith<ApiProblemException> { repository.endSession("s-gone") }

            assertEquals("/problems/not-found", refused.problem.type)
        }

    @Test
    fun endingAllThenSigningOutOnThePhoneAsksTheServerNothingMore() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.endAllSessions()
            fixture.auth.sessionEnded()

            assertEquals(listOf("DELETE /api/v1/account/sessions"), fixture.requests.map { "${it.method} ${it.path}" })
            assertIs<SessionState.SignedOut>(fixture.auth.session.value)
        }
}
