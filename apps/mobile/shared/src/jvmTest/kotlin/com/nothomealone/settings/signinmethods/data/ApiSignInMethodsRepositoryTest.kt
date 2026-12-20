package com.nothomealone.settings.signinmethods.data

import app.cash.turbine.test
import com.nothomealone.auth.ApiMeta
import com.nothomealone.auth.ApiMetaVersion
import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.auth.passkeys.PasskeyPromptResult
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.profile.SignedInFixture
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

class ApiSignInMethodsRepositoryTest {
    private val directory = Files.createTempDirectory("api-sign-in-methods-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val googleLinkJson =
        """
        {"kind":"sso","link":{"id":"l-1","providerId":"p-google","providerKind":"google","providerName":"Google",
          "providerEnabled":false,"email":"anna@example.com","emailVerified":true,
          "createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}}
        """.trimIndent()

    /** A linked sign-in with a provider of [kind], as the server answers it. */
    private fun linkJson(kind: String) =
        """{"kind":"sso","link":{"id":"l-$kind","providerId":"p-$kind","providerKind":"$kind","providerName":"$kind",""" +
            """"providerEnabled":true,"email":null,"emailVerified":false,"createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}}"""

    private fun methodsJson(
        secondStepRequired: Boolean,
        links: List<String> = listOf(googleLinkJson),
    ) = """
        {"methods":[
          {"kind":"password"},
          {"kind":"passkey","passkey":{"id":"pk-1","kind":"passkey","name":"Pixel 8",
            "createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":"2026-12-15T08:00:00.000Z"}},
          ${links.joinToString(",")}
         ],
         "secondFactors":[
          {"id":"pk-1","kind":"passkey","name":"Pixel 8","createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":"2026-12-15T08:00:00.000Z"},
          {"id":"totp-1","kind":"totp","name":"Aegis","createdAt":"2026-11-02T10:00:00.000Z","lastUsedAt":null}
         ],
         "recoveryCodesLeft":7,"secondFactorRequired":true,"secondStepRequired":$secondStepRequired}
        """.trimIndent()

    /** The phone's passkey prompt, which answers [answer] and keeps the options it was asked with. */
    private class FakePrompt(
        private val answer: PasskeyPromptResult,
    ) : PasskeyPrompt {
        val asked = mutableListOf<String>()

        override suspend fun create(optionsJson: String): PasskeyPromptResult {
            asked += optionsJson
            return answer
        }

        override suspend fun get(optionsJson: String): PasskeyPromptResult = PasskeyPromptResult.Unavailable
    }

    private val registrationJson =
        """{"id":"cred-1","rawId":"cred-1","type":"public-key","response":{"clientDataJSON":"eyJ0Ijoi","attestationObject":"o2Nm",""" +
            """"transports":["internal","hybrid"]},"clientExtensionResults":{"credProps":{"rk":true}},"authenticatorAttachment":"platform"}"""

    private val creationOptions =
        """{"challenge":"Y2hhbGxlbmdl","rp":{"id":"home.example","name":"NotHomeAlone"},""" +
            """"pubKeyCredParams":[{"type":"public-key","alg":-7},{"type":"public-key","alg":-257}],"excludeCredentials":[]}"""

    private fun nativePasskeys(
        prompt: PasskeyPrompt = PasskeyPrompt.Unavailable,
        appPasskeys: Boolean = true,
    ) = NativePasskeys(prompt, MutableStateFlow(ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = appPasskeys)))

    private suspend fun TestScope.repository(
        fixture: SignedInFixture,
        secondStepRequired: Boolean = true,
        passkeys: NativePasskeys = nativePasskeys(),
        links: List<String> = listOf(googleLinkJson),
    ): ApiSignInMethodsRepository {
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/account/sign-in-methods" -> {
                    respond(methodsJson(secondStepRequired, links), headers = fixture.jsonHeaders)
                }

                "GET /api/v1/sso/providers" -> {
                    respond(
                        """{"providers":[{"id":"p-facebook","kind":"facebook","name":"Facebook"},""" +
                            """{"id":"p-microsoft","kind":"microsoft","name":"Microsoft"},""" +
                            """{"id":"p-apple","kind":"apple","name":"Apple"},""" +
                            """{"id":"p-later","kind":"some-future-kind","name":"Later"}]}""",
                        headers = fixture.jsonHeaders,
                    )
                }

                "DELETE /api/v1/account/second-factors/totp-1", "DELETE /api/v1/account/password" -> {
                    respond("", HttpStatusCode.NoContent)
                }

                "POST /api/v1/account/passkeys/options" -> {
                    respond("""{"options":$creationOptions}""", headers = fixture.jsonHeaders)
                }

                "POST /api/v1/account/passkeys" -> {
                    respond(
                        """{"secondFactor":{"id":"pk-2","kind":"passkey","name":"Work phone","createdAt":"2026-12-16T10:00:00.000Z",
                           "lastUsedAt":null},"recoveryCodes":null}""",
                        HttpStatusCode.Created,
                        fixture.jsonHeaders,
                    )
                }

                "POST /api/v1/account/second-factors/totp/start" -> {
                    respond(
                        """{"enrolmentToken":"enrol-1","qrCode":"data:image/svg+xml;base64,PHN2Zz4=","setupKey":"JBSWY3DPEHPK3PXP",
                           "otpauthUri":"otpauth://totp/NotHomeAlone:anna?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
                           "expiresAt":"2026-12-16T10:15:00.000Z"}""",
                        headers = fixture.jsonHeaders,
                    )
                }

                else -> {
                    respond(
                        """{"type":"/problems/not-found","title":"Not found","status":404}""",
                        HttpStatusCode.NotFound,
                        problemJsonHeaders,
                    )
                }
            }
        }
        fixture.signIn()
        return ApiSignInMethodsRepository(QueryCache(), SignedInApi(fixture.client, fixture.auth.session), passkeys)
    }

    @Test
    fun loadsTheMethods() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            repository.methods.test {
                assertEquals(LoadState.Loading, awaitItem())
                val methods = assertIs<LoadState.Content<SignInMethods>>(awaitItem()).data
                assertEquals(
                    SignInMethods(
                        hasPassword = true,
                        passkeys =
                            listOf(
                                PasskeyItem(
                                    "pk-1",
                                    "Pixel 8",
                                    Instant.parse("2026-11-01T10:00:00Z"),
                                    Instant.parse("2026-12-15T08:00:00Z"),
                                ),
                            ),
                        linkedSignIns =
                            listOf(
                                SsoLinkItem(
                                    id = "l-1",
                                    providerId = "p-google",
                                    providerKind = SsoProviderKind.Google,
                                    providerName = "Google",
                                    providerEnabled = false,
                                    email = "anna@example.com",
                                    createdAt = Instant.parse("2026-10-01T10:00:00Z"),
                                    lastUsedAt = null,
                                ),
                            ),
                        authenticatorApps = listOf(TotpItem("totp-1", "Aegis", Instant.parse("2026-11-02T10:00:00Z"), null)),
                        recoveryCodes = RecoveryCodesState.Available(7),
                        secondFactorRequired = true,
                    ),
                    methods,
                )
                assertEquals(3, methods.signInMethodCount)
                assertEquals(2, methods.secondFactorCount)
            }
        }

    @Test
    fun readsFacebookMicrosoftAndALinkOfAKindItDoesNotKnowAsAGenericProvider() =
        runTest {
            val links = listOf(linkJson("facebook"), linkJson("microsoft"), linkJson("apple"), linkJson("some-future-kind"))
            val repository = repository(SignedInFixture(backgroundScope, directory), links = links)

            val methods = assertIs<LoadState.Content<SignInMethods>>(repository.methods.first { it !is LoadState.Loading }).data
            assertEquals(
                listOf(SsoProviderKind.Facebook, SsoProviderKind.Microsoft, SsoProviderKind.Apple, SsoProviderKind.Oidc),
                methods.linkedSignIns.map { it.providerKind },
            )
        }

    @Test
    fun readsTheProvidersToLinkWithAKindItDoesNotKnowAsAGenericProvider() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            assertEquals(
                listOf(
                    SsoProvider("p-facebook", SsoProviderKind.Facebook, "Facebook"),
                    SsoProvider("p-microsoft", SsoProviderKind.Microsoft, "Microsoft"),
                    SsoProvider("p-apple", SsoProviderKind.Apple, "Apple"),
                    SsoProvider("p-later", SsoProviderKind.Oidc, "Later"),
                ),
                assertIs<LoadState.Content<List<SsoProvider>>>(repository.providers.first { it !is LoadState.Loading }).data,
            )
        }

    @Test
    fun withNoSecondStepThereAreNoRecoveryCodes() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory), secondStepRequired = false)

            repository.methods.test {
                assertEquals(LoadState.Loading, awaitItem())
                assertEquals(RecoveryCodesState.NotNeeded, assertIs<LoadState.Content<SignInMethods>>(awaitItem()).data.recoveryCodes)
            }
        }

    @Test
    fun aWriteLoadsTheListAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val repository = repository(fixture)

            repository.methods.test {
                skipItems(2)
                repository.removeSecondFactor("totp-1")

                assertIs<LoadState.Content<SignInMethods>>(awaitItem())
            }
            assertEquals(
                listOf(
                    "GET /api/v1/account/sign-in-methods",
                    "DELETE /api/v1/account/second-factors/totp-1",
                    "GET /api/v1/account/sign-in-methods",
                ),
                fixture.requests.map { "${it.method} ${it.path}" },
            )
        }

    @Test
    fun startingAnAuthenticatorAppGivesItsLinkForThisPhone() =
        runTest {
            val repository = repository(SignedInFixture(backgroundScope, directory))

            assertEquals(
                TotpEnrolment(
                    enrolmentToken = "enrol-1",
                    qrCode = "data:image/svg+xml;base64,PHN2Zz4=",
                    setupKey = "JBSWY3DPEHPK3PXP",
                    otpauthUri = "otpauth://totp/NotHomeAlone:anna?secret=JBSWY3DPEHPK3PXP&issuer=NotHomeAlone",
                    expiresAt = Instant.parse("2026-12-16T10:15:00Z"),
                ),
                repository.startAuthenticatorApp(),
            )
        }

    @Test
    fun aPasskeyMadeInTheAppIsSentWholeWithItsNameAndTheListLoadsAgain() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val prompt = FakePrompt(PasskeyPromptResult.Answered(registrationJson))
            val repository = repository(fixture, passkeys = nativePasskeys(prompt))

            var result: NativePasskeyResult<AddedPasskey>? = null
            repository.methods.test {
                skipItems(2)
                result = repository.addPasskey("Work phone")
                // Added, the list loads again.
                assertIs<LoadState.Content<SignInMethods>>(awaitItem())
            }

            assertEquals(
                NativePasskeyResult.Done(
                    AddedPasskey(PasskeyItem("pk-2", "Work phone", Instant.parse("2026-12-16T10:00:00Z"), null), recoveryCodes = null),
                ),
                result,
            )
            assertEquals(listOf(Json.parseToJsonElement(creationOptions)), prompt.asked.map(Json::parseToJsonElement))
            val added = fixture.requests.single { it.method == "POST" && it.path == "/api/v1/account/passkeys" }
            val body = Json.parseToJsonElement(added.body).jsonObject
            assertEquals(Json.parseToJsonElement(registrationJson), body["response"])
            assertEquals(JsonPrimitive("Work phone"), body["name"])
            assertEquals(setOf("response", "name"), body.keys)
        }

    @Test
    fun aServerThatDoesntTrustTheAppsPasskeysHandsOffWithoutAsking() =
        runTest {
            val fixture = SignedInFixture(backgroundScope, directory)
            val prompt = FakePrompt(PasskeyPromptResult.Answered(registrationJson))
            val repository = repository(fixture, passkeys = nativePasskeys(prompt, appPasskeys = false))

            assertFalse(repository.passkeysInApp.first())
            assertEquals(NativePasskeyResult.HandOff, repository.addPasskey("Work phone"))
            assertTrue(prompt.asked.isEmpty())
            assertTrue(fixture.requests.isEmpty())
        }

    private fun refusal(
        type: String,
        vararg reasons: String,
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = 409, reasons = reasons.toList()), headersOf())

    @Test
    fun namesTheRefusalsTheScreenExplains() {
        assertEquals(SignInMethodsRefusal.LastSecondFactor, refusal("/problems/last-second-factor").toSignInMethodsRefusal())
        assertEquals(SignInMethodsRefusal.LastSignInMethod, refusal("/problems/last-sign-in-method").toSignInMethodsRefusal())
        assertEquals(
            SignInMethodsRefusal.PasswordRejected(setOf(PasswordRejection.TooShort, PasswordRejection.Breached)),
            refusal("/problems/password-rejected", "too-short", "breached", "something-new").toSignInMethodsRefusal(),
        )
        assertEquals(
            SignInMethodsRefusal.SecondFactorFailed(SecondFactorFailure.WrongCode),
            refusal("/problems/second-factor-failed").toSignInMethodsRefusal(),
        )
        assertEquals(
            SignInMethodsRefusal.SecondFactorFailed(SecondFactorFailure.EnrolmentExpired),
            refusal("/problems/second-factor-failed", "enrolment-expired").toSignInMethodsRefusal(),
        )
        assertNull(refusal("/problems/not-found").toSignInMethodsRefusal())
    }
}
