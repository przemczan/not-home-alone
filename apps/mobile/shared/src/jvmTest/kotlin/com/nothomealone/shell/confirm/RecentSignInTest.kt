package com.nothomealone.shell.confirm

import com.nothomealone.auth.SessionState
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.SignedInFixture
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.post
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull

/** Confirm it's you against a mock server, where Anna's write needs a recent sign-in until she confirms. */
class RecentSignInTest {
    private val directory = Files.createTempDirectory("recent-sign-in-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val opened = mutableListOf<String>()
    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return true
            }

            override fun openExternally(url: String) = openInTab(url)
        }

    private var confirmed = false

    /** How many times the write reached the server. */
    private val writes = MutableStateFlow(0)

    private lateinit var fixture: SignedInFixture

    private fun problem(
        type: String,
        status: HttpStatusCode,
    ) = """{"type":"$type","title":"Refused","status":${status.value}}"""

    private suspend fun TestScope.recentSignIn(
        methods: String? = PASSWORD_AND_PASSKEY,
        confirmAnswer: HttpStatusCode? = null,
        /** The sign-in methods answer once this returns. */
        methodsAnswered: suspend () -> Unit = {},
        /** Confirm it's you answers once this returns. */
        confirmAnswered: suspend () -> Unit = {},
    ): RecentSignIn {
        fixture = SignedInFixture(backgroundScope, directory)
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/members" -> {
                    if (confirmed) {
                        respond("made", HttpStatusCode.Created)
                    } else {
                        respond(
                            problem("/problems/recent-sign-in-required", HttpStatusCode.Forbidden),
                            HttpStatusCode.Forbidden,
                            problemJsonHeaders,
                        )
                    }
                }

                "GET /api/v1/account/sign-in-methods" -> {
                    methodsAnswered()
                    if (methods == null) {
                        respond(
                            problem("/problems/internal", HttpStatusCode.InternalServerError),
                            HttpStatusCode.InternalServerError,
                            problemJsonHeaders,
                        )
                    } else {
                        respond(methods, headers = fixture.jsonHeaders)
                    }
                }

                "POST /api/v1/session/confirm" -> {
                    confirmAnswered()
                    when {
                        confirmAnswer == HttpStatusCode.TooManyRequests -> {
                            respond(problem("/problems/rate-limited", confirmAnswer), confirmAnswer, problemJsonHeaders)
                        }

                        confirmAnswer == HttpStatusCode.ServiceUnavailable -> {
                            respond(problem("/problems/busy", confirmAnswer), confirmAnswer, problemJsonHeaders)
                        }

                        fixture.requests
                            .last()
                            .body
                            .contains(PASSWORD) -> {
                            confirmed = true
                            respond(signedInSessionJson(), headers = fixture.jsonHeaders)
                        }

                        else -> {
                            respond(
                                problem("/problems/sign-in-failed", HttpStatusCode.Unauthorized),
                                HttpStatusCode.Unauthorized,
                                problemJsonHeaders,
                            )
                        }
                    }
                }

                else -> {
                    respond(problem("/problems/not-found", HttpStatusCode.NotFound), HttpStatusCode.NotFound, problemJsonHeaders)
                }
            }
        }
        fixture.signIn()
        return RecentSignIn(SignedInApi(fixture.client, fixture.auth.session), fixture.auth.session, browser)
    }

    private suspend fun write(path: String = "/api/v1/members"): String =
        try {
            fixture.client.post("${fixture.server.origin}$path").bodyAsText()
        } finally {
            writes.update { it + 1 }
        }

    private fun seen() = fixture.requests.map { "${it.method} ${it.path}" }

    @Test
    fun aWriteThatNeedsNoConfirmingIsDoneAtOnce() =
        runTest {
            val recentSignIn = recentSignIn()
            confirmed = true

            assertEquals(RecentSignInResult.Done("made"), recentSignIn.run("/admin/members") { write() })
            assertNull(recentSignIn.prompt.value)
        }

    @Test
    fun confirmingMakesTheWriteAgainAndKeepsTheToken() =
        runTest {
            val recentSignIn = recentSignIn()

            val result = async { recentSignIn.run("/admin/members") { write() } }
            val prompt = recentSignIn.prompt.first { it != null }
            assertEquals(ConfirmPrompt(hasPassword = true, otherWays = true), prompt)
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done("made"), result.await())
            assertNull(recentSignIn.prompt.value)
            assertEquals(
                listOf(
                    "POST /api/v1/members",
                    "GET /api/v1/account/sign-in-methods",
                    "POST /api/v1/session/confirm",
                    "POST /api/v1/members",
                ),
                seen(),
            )
            assertEquals(
                PASSWORD,
                Json
                    .parseToJsonElement(fixture.requests[2].body)
                    .jsonObject["password"]
                    ?.jsonPrimitive
                    ?.content,
            )
            assertEquals("Bearer tok-1", fixture.requests.last().headers["Authorization"])
        }

    @Test
    fun aWrongPasswordKeepsTheSheetAndTheSession() =
        runTest {
            val recentSignIn = recentSignIn()

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm("not the password")

            assertEquals(ConfirmError.WrongPassword, recentSignIn.prompt.value?.error)
            assertIs<SessionState.SignedIn>(fixture.auth.session.value)
            recentSignIn.passwordEdited()
            assertNull(recentSignIn.prompt.value?.error)

            recentSignIn.confirm(PASSWORD)
            assertEquals(RecentSignInResult.Done("made"), result.await())
        }

    @Test
    fun anEmptyPasswordAsksTheServerNothing() =
        runTest {
            val recentSignIn = recentSignIn()

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm("")

            assertEquals(ConfirmError.PasswordRequired, recentSignIn.prompt.value?.error)
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
            assertEquals(listOf("POST /api/v1/members", "GET /api/v1/account/sign-in-methods"), seen())
        }

    @Test
    fun tooManyTriesSaySo() =
        runTest {
            val recentSignIn = recentSignIn(confirmAnswer = HttpStatusCode.TooManyRequests)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(ConfirmError.RateLimited, recentSignIn.prompt.value?.error)
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun aBusyServerSaysSo() =
        runTest {
            val recentSignIn = recentSignIn(confirmAnswer = HttpStatusCode.ServiceUnavailable)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(ConfirmError.Busy, recentSignIn.prompt.value?.error)
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun writesWaitingTogetherShareOnePrompt() =
        runTest {
            val recentSignIn = recentSignIn()

            val first = async { recentSignIn.run("/admin/members") { write() } }
            val second = async { recentSignIn.run("/admin/members") { write() } }
            writes.first { it == 2 }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done("made"), first.await())
            assertEquals(RecentSignInResult.Done("made"), second.await())
            assertEquals(4, writes.value)
            assertEquals(1, seen().count { it == "GET /api/v1/account/sign-in-methods" })
            assertEquals(1, seen().count { it == "POST /api/v1/session/confirm" })
        }

    @Test
    fun theFirstWriteGoneBeforeThePromptShowsDropsTheOthers() =
        runTest {
            val held = CompletableDeferred<Unit>()
            val recentSignIn = recentSignIn(methodsAnswered = { held.await() })

            val first = async { recentSignIn.run("/admin/members") { write() } }
            val second = async { recentSignIn.run("/admin/members") { write() } }
            writes.first { it == 2 }
            first.cancel()

            assertEquals(RecentSignInResult.Cancelled, second.await())
            assertNull(recentSignIn.prompt.value)
            held.complete(Unit)
        }

    @Test
    fun cancellingDropsTheWrite() =
        runTest {
            val recentSignIn = recentSignIn()

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.cancel()

            assertEquals(RecentSignInResult.Cancelled, result.await())
            assertNull(recentSignIn.prompt.value)
            assertEquals(1, writes.value)
        }

    @Test
    fun cancellingWhileThePasswordIsCheckedDropsTheWrite() =
        runTest {
            val reached = CompletableDeferred<Unit>()
            val held = CompletableDeferred<Unit>()
            val recentSignIn =
                recentSignIn(
                    confirmAnswered = {
                        reached.complete(Unit)
                        held.await()
                    },
                )

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            val confirming = async { recentSignIn.confirm(PASSWORD) }
            reached.await()
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())

            // The server accepts the password after all: the dropped write isn't made again.
            held.complete(Unit)
            confirming.await()
            assertNull(recentSignIn.prompt.value)
            assertEquals(1, writes.value)
            assertEquals(1, seen().count { it == "POST /api/v1/members" })
        }

    @Test
    fun theSheetClosingAfterAnAnswerLeavesTheNextWrite() =
        runTest {
            var held = CompletableDeferred(Unit)
            val recentSignIn = recentSignIn(methodsAnswered = { held.await() })

            val first = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.continueOnWeb()
            assertEquals(RecentSignInResult.HandedOff, first.await())

            held = CompletableDeferred()
            val second = async { recentSignIn.run("/admin/members") { write() } }
            writes.first { it == 2 }
            // The answered sheet is off screen only now, while the next prompt is still on its way.
            recentSignIn.cancel()
            held.complete(Unit)
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done("made"), second.await())
        }

    @Test
    fun aMemberWithNoPasswordContinuesOnTheWeb() =
        runTest {
            val recentSignIn = recentSignIn(methods = PASSKEY_ONLY)

            val result = async { recentSignIn.run("/account/sign-in-methods") { write() } }
            assertEquals(ConfirmPrompt(hasPassword = false, otherWays = true), recentSignIn.prompt.first { it != null })
            recentSignIn.continueOnWeb()

            assertEquals(RecentSignInResult.HandedOff, result.await())
            assertEquals(listOf("https://home.example/account/sign-in-methods"), opened)
            assertNull(recentSignIn.prompt.value)
        }

    @Test
    fun withTheMethodsUnknownThePasswordIsAsked() =
        runTest {
            val recentSignIn = recentSignIn(methods = null)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            assertEquals(ConfirmPrompt(hasPassword = true, otherWays = false), recentSignIn.prompt.first { it != null })
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done("made"), result.await())
        }

    @Test
    fun otherFailuresReachTheCaller() =
        runTest {
            val recentSignIn = recentSignIn()

            val refused = assertFailsWith<ApiProblemException> { recentSignIn.run("/admin/members") { write("/api/v1/gone") } }

            assertEquals("/problems/not-found", refused.problem.type)
            assertNull(recentSignIn.prompt.value)
        }

    private companion object {
        const val PASSWORD = "correct horse battery staple"

        const val PASSWORD_AND_PASSKEY =
            """{"methods":[{"kind":"password"},{"kind":"passkey","passkey":{"id":"pk-1","kind":"passkey","name":"Pixel 8",
               "createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}}],
               "secondFactors":[{"id":"pk-1","kind":"passkey","name":"Pixel 8","createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}],
               "recoveryCodesLeft":10,"secondFactorRequired":true,"secondStepRequired":true}"""

        const val PASSKEY_ONLY =
            """{"methods":[{"kind":"passkey","passkey":{"id":"pk-1","kind":"passkey","name":"Pixel 8",
               "createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}}],
               "secondFactors":[{"id":"pk-1","kind":"passkey","name":"Pixel 8","createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}],
               "recoveryCodesLeft":10,"secondFactorRequired":false,"secondStepRequired":true}"""
    }
}
