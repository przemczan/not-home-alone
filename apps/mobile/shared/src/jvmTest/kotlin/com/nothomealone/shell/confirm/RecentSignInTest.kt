package com.nothomealone.shell.confirm

import com.nothomealone.auth.ApiMeta
import com.nothomealone.auth.ApiMetaVersion
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.passkeys.FakePasskeyPrompt
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.auth.passkeys.PasskeyPromptResult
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
import kotlin.test.assertFalse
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

    /** The phone's passkey prompt, which keeps the options it was asked with and answers with [answer]. */
    private class FakePrompt(
        private val answer: suspend () -> PasskeyPromptResult,
    ) : PasskeyPrompt {
        val asked = mutableListOf<String>()

        override suspend fun create(optionsJson: String): PasskeyPromptResult = PasskeyPromptResult.Unavailable

        override suspend fun get(optionsJson: String): PasskeyPromptResult {
            asked += optionsJson
            return answer()
        }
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
        /** Whether the server trusts the app's passkeys (`appPasskeys` in `/api/meta`). */
        appPasskeys: Boolean = false,
        passkeyPrompt: PasskeyPrompt = FakePasskeyPrompt(),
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

                "POST /api/v1/session/confirm/passkey/options" -> {
                    respond("""{"options":$REQUEST_OPTIONS}""", headers = fixture.jsonHeaders)
                }

                "POST /api/v1/session/confirm/passkey" -> {
                    val passkey =
                        Json
                            .parseToJsonElement(fixture.requests.last().body)
                            .jsonObject["response"]
                            ?.jsonObject
                            ?.get("id")
                            ?.jsonPrimitive
                            ?.content
                    if (passkey == "pk-1") {
                        confirmed = true
                        respond(signedInSessionJson(), headers = fixture.jsonHeaders)
                    } else {
                        respond(
                            problem("/problems/sign-in-failed", HttpStatusCode.Unauthorized),
                            HttpStatusCode.Unauthorized,
                            problemJsonHeaders,
                        )
                    }
                }

                else -> {
                    respond(problem("/problems/not-found", HttpStatusCode.NotFound), HttpStatusCode.NotFound, problemJsonHeaders)
                }
            }
        }
        fixture.signIn()
        val meta = ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = appPasskeys)
        return RecentSignIn(
            SignedInApi(fixture.client, fixture.auth.session),
            fixture.auth.session,
            browser,
            NativePasskeys(passkeyPrompt, MutableStateFlow(meta)),
        )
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
    fun aPasskeyIsOfferedWhenTheMemberHasOneAndTheServerTrustsTheApp() =
        runTest {
            val recentSignIn = recentSignIn(appPasskeys = true)

            val result = async { recentSignIn.run("/admin/members") { write() } }

            // The passkey is used here, so the web has no other way for a member without a linked sign-in.
            assertEquals(ConfirmPrompt(hasPassword = true, otherWays = false, passkey = true), recentSignIn.prompt.first { it != null })
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun aServerThatDoesntTrustTheAppLeavesThePasskeyToTheWeb() =
        runTest {
            val recentSignIn = recentSignIn(appPasskeys = false)

            val result = async { recentSignIn.run("/admin/members") { write() } }

            assertEquals(ConfirmPrompt(hasPassword = true, otherWays = true, passkey = false), recentSignIn.prompt.first { it != null })
            recentSignIn.confirmWithPasskey()
            assertFalse(seen().any { it.startsWith("POST /api/v1/session/confirm/passkey") })
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun aMemberWithNoPasskeyIsOfferedNone() =
        runTest {
            val recentSignIn = recentSignIn(methods = PASSWORD_ONLY, appPasskeys = true)

            val result = async { recentSignIn.run("/admin/members") { write() } }

            assertEquals(ConfirmPrompt(hasPassword = true, otherWays = false, passkey = false), recentSignIn.prompt.first { it != null })
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun aMemberWithNoPasswordUsesTheirPasskeyOrALinkedSignInOnTheWeb() =
        runTest {
            val recentSignIn = recentSignIn(methods = PASSKEY_AND_GOOGLE, appPasskeys = true)

            val result = async { recentSignIn.run("/account/sign-in-methods") { write() } }

            assertEquals(ConfirmPrompt(hasPassword = false, otherWays = true, passkey = true), recentSignIn.prompt.first { it != null })
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
        }

    @Test
    fun confirmingWithAPasskeyMakesTheWriteAgain() =
        runTest {
            val prompt = FakePrompt { PasskeyPromptResult.Answered(ASSERTION) }
            val recentSignIn = recentSignIn(appPasskeys = true, passkeyPrompt = prompt)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirmWithPasskey()

            assertEquals(RecentSignInResult.Done("made"), result.await())
            assertNull(recentSignIn.prompt.value)
            assertEquals(listOf(REQUEST_OPTIONS), prompt.asked)
            assertEquals(
                listOf(
                    "POST /api/v1/members",
                    "GET /api/v1/account/sign-in-methods",
                    "POST /api/v1/session/confirm/passkey/options",
                    "POST /api/v1/session/confirm/passkey",
                    "POST /api/v1/members",
                ),
                seen(),
            )
            // The passkey's answer goes back whole, under `response`.
            assertEquals(
                Json.parseToJsonElement(ASSERTION),
                Json.parseToJsonElement(fixture.requests[3].body).jsonObject["response"],
            )
            assertEquals("Bearer tok-1", fixture.requests.last().headers["Authorization"])
        }

    @Test
    fun closingThePasskeyPromptKeepsTheSheet() =
        runTest {
            val open = CompletableDeferred<Unit>()
            val closed = CompletableDeferred<Unit>()
            val prompt =
                FakePrompt {
                    open.complete(Unit)
                    closed.await()
                    PasskeyPromptResult.Cancelled
                }
            val recentSignIn = recentSignIn(appPasskeys = true, passkeyPrompt = prompt)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            val shown = recentSignIn.prompt.first { it != null }
            val confirming = async { recentSignIn.confirmWithPasskey() }
            open.await()
            assertEquals(ConfirmWay.Passkey, recentSignIn.prompt.value?.confirming)
            closed.complete(Unit)
            confirming.await()

            assertEquals(shown, recentSignIn.prompt.value)
            assertFalse(result.isCompleted)
            recentSignIn.confirm(PASSWORD)
            assertEquals(RecentSignInResult.Done("made"), result.await())
        }

    @Test
    fun aPasskeyTheAppCantUseContinuesOnTheWeb() =
        runTest {
            val prompt = FakePrompt { PasskeyPromptResult.Unavailable }
            val recentSignIn = recentSignIn(appPasskeys = true, passkeyPrompt = prompt)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirmWithPasskey()

            assertEquals(RecentSignInResult.HandedOff, result.await())
            assertEquals(listOf("https://home.example/admin/members"), opened)
            assertNull(recentSignIn.prompt.value)
            assertFalse(seen().contains("POST /api/v1/session/confirm/passkey"))
        }

    @Test
    fun aRefusedPasskeySaysSoAndKeepsTheSession() =
        runTest {
            val prompt = FakePrompt { PasskeyPromptResult.Answered(ASSERTION.replace("pk-1", "pk-gone")) }
            val recentSignIn = recentSignIn(appPasskeys = true, passkeyPrompt = prompt)

            val result = async { recentSignIn.run("/admin/members") { write() } }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirmWithPasskey()

            assertEquals(ConfirmError.PasskeyFailed, recentSignIn.prompt.value?.error)
            assertNull(recentSignIn.prompt.value?.confirming)
            assertIs<SessionState.SignedIn>(fixture.auth.session.value)
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, result.await())
            assertEquals(1, writes.value)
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

        /** `PublicKeyCredentialRequestOptionsJSON`, as the server writes it. */
        const val REQUEST_OPTIONS = """{"challenge":"Y2hhbGxlbmdl","rpId":"home.example","userVerification":"preferred"}"""

        /** Pixel 8's `AuthenticationResponseJSON`. */
        const val ASSERTION =
            """{"id":"pk-1","rawId":"pk-1","type":"public-key","clientExtensionResults":{},"authenticatorAttachment":"platform",
               "response":{"clientDataJSON":"Y2Q","authenticatorData":"YWQ","signature":"c2ln","userHandle":"bTE"}}"""

        const val PASSWORD_ONLY =
            """{"methods":[{"kind":"password"}],"secondFactors":[],"recoveryCodesLeft":0,
               "secondFactorRequired":false,"secondStepRequired":false}"""

        const val PASSKEY_AND_GOOGLE =
            """{"methods":[{"kind":"passkey","passkey":{"id":"pk-1","kind":"passkey","name":"Pixel 8",
               "createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}},
               {"kind":"sso","link":{"id":"l-1","providerId":"p-google","providerKind":"google","providerName":"Google",
               "providerEnabled":true,"email":"anna@example.com","emailVerified":true,
               "createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}}],
               "secondFactors":[{"id":"pk-1","kind":"passkey","name":"Pixel 8","createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":null}],
               "recoveryCodesLeft":10,"secondFactorRequired":false,"secondStepRequired":true}"""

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
