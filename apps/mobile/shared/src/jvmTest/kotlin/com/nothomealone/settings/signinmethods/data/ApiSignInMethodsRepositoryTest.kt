package com.nothomealone.settings.signinmethods.data

import app.cash.turbine.test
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
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.time.Instant

class ApiSignInMethodsRepositoryTest {
    private val directory = Files.createTempDirectory("api-sign-in-methods-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private fun methodsJson(secondStepRequired: Boolean) =
        """
        {"methods":[
          {"kind":"password"},
          {"kind":"passkey","passkey":{"id":"pk-1","kind":"passkey","name":"Pixel 8",
            "createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":"2026-12-15T08:00:00.000Z"}},
          {"kind":"sso","link":{"id":"l-1","providerId":"p-google","providerKind":"google","providerName":"Google",
            "providerEnabled":false,"email":"anna@example.com","emailVerified":true,
            "createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}}
         ],
         "secondFactors":[
          {"id":"pk-1","kind":"passkey","name":"Pixel 8","createdAt":"2026-11-01T10:00:00.000Z","lastUsedAt":"2026-12-15T08:00:00.000Z"},
          {"id":"totp-1","kind":"totp","name":"Aegis","createdAt":"2026-11-02T10:00:00.000Z","lastUsedAt":null}
         ],
         "recoveryCodesLeft":7,"secondFactorRequired":true,"secondStepRequired":$secondStepRequired}
        """.trimIndent()

    private suspend fun TestScope.repository(
        fixture: SignedInFixture,
        secondStepRequired: Boolean = true,
    ): ApiSignInMethodsRepository {
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/account/sign-in-methods" -> {
                    respond(methodsJson(secondStepRequired), headers = fixture.jsonHeaders)
                }

                "DELETE /api/v1/account/second-factors/totp-1", "DELETE /api/v1/account/password" -> {
                    respond("", HttpStatusCode.NoContent)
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
        return ApiSignInMethodsRepository(QueryCache(), SignedInApi(fixture.client, fixture.auth.session))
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
