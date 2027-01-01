package com.nothomealone.auth

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import com.nothomealone.auth.passkeys.FakePasskeyPrompt
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPromptResult
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.platform.DeviceSettings
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.client.request.get
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.io.IOException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okio.Path.Companion.toPath
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AuthRepositoryTest {
    private val directory = Files.createTempDirectory("auth-repository-test")
    private var storeCount = 0
    private val requests = CopyOnWriteArrayList<String>()
    private val secure = FakeSecureStore()
    private val tokens = BearerTokenStore(secure)
    private var cleaned = 0
    private var handler: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = { respond("", HttpStatusCode.NotFound) }
    private val counters = mutableListOf<QueuedChangesCounter>()
    private val cleaners = mutableListOf<SignOutCleaner>()
    private lateinit var settings: DeviceSettings
    private lateinit var repository: AuthRepository
    private lateinit var dataStore: DataStore<Preferences>
    private lateinit var client: HttpClient

    private val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val passkeyPrompt = FakePasskeyPrompt()
    private val serverMeta = MutableStateFlow<ApiMeta?>(ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = true))

    private fun TestScope.setUp(phone: PhoneAccountSignIn = PhoneAccountSignIn.Unavailable) {
        dataStore =
            PreferenceDataStoreFactory.createWithPath(scope = backgroundScope) {
                directory.resolve("settings-${storeCount++}.preferences_pb").toString().toPath()
            }
        settings = DeviceSettings(dataStore)
        lateinit var created: AuthRepository
        client =
            testApiClient(
                tokenProvider = TokenProvider { tokens.bearerToken() },
                onUnauthorized = { created.sessionEnded() },
            ) { request ->
                requests += "${request.method.value} ${request.url.encodedPath}"
                handler(request)
            }
        created =
            AuthRepository(
                httpClient = client,
                tokenStore = tokens,
                deviceSettings = settings,
                redirectUri = REDIRECT,
                signOutCleaners = { listOf(SignOutCleaner { cleaned++ }) + cleaners + tokens },
                queuedChangesCounters = { counters },
                phoneAccountSignIn = phone,
                nativePasskeys = NativePasskeys(passkeyPrompt, serverMeta),
            )
        repository = created
    }

    private fun session(id: String = "m1") = signedInSessionJson(id)

    private fun MockRequestHandleScope.json(
        body: String,
        status: HttpStatusCode = HttpStatusCode.OK,
    ) = respond(body, status, jsonHeaders)

    private fun happyPath() {
        handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/app-sign-in/token" -> json("""{"token":"tok-1","session":${session()}}""")
                "GET /api/v1/session" -> json(session())
                "DELETE /api/v1/session" -> json("""{"signedIn":false,"needsSetup":false,"secondFactorPending":null}""")
                else -> respond("", HttpStatusCode.NotFound)
            }
        }
    }

    private suspend fun signIn(): Boolean {
        repository.chooseServer(testServer)
        return repository.completeSignIn(testServer, "code-1", "verifier-1")
    }

    @Test
    fun swapsTheCodeThenLoadsTheSessionWithTheToken() =
        runTest {
            setUp()
            var swapBody: String? = null
            var sessionAuthorization: String? = null
            var swapAuthorization: String? = null
            handler = { request ->
                when ("${request.method.value} ${request.url.encodedPath}") {
                    "POST /api/v1/app-sign-in/token" -> {
                        swapBody = request.body.toByteArray().decodeToString()
                        swapAuthorization = request.headers[HttpHeaders.Authorization]
                        json("""{"token":"tok-1","session":${session()}}""")
                    }

                    "GET /api/v1/session" -> {
                        sessionAuthorization = request.headers[HttpHeaders.Authorization]
                        assertEquals("home.nowak.family", request.url.host)
                        json(session())
                    }

                    else -> {
                        respond("", HttpStatusCode.NotFound)
                    }
                }
            }

            assertTrue(signIn())

            assertEquals(listOf("POST /api/v1/app-sign-in/token", "GET /api/v1/session"), requests)
            val sent = Json.parseToJsonElement(checkNotNull(swapBody)).jsonObject
            assertEquals("code-1", sent["code"]?.jsonPrimitive?.content)
            assertEquals("verifier-1", sent["codeVerifier"]?.jsonPrimitive?.content)
            assertEquals(REDIRECT, sent["redirectUri"]?.jsonPrimitive?.content)
            assertNull(swapAuthorization)
            assertEquals("Bearer tok-1", sessionAuthorization)
            assertEquals(mapOf("bearer_token" to "tok-1"), secure.secrets)
            val signedIn = assertIs<SessionState.SignedIn>(repository.session.value)
            assertEquals(testServer, signedIn.server)
            assertEquals(
                SignedInMember("m1", "Anna", true, role = MemberRole.Parent, language = "pl", colour = "blue"),
                signedIn.member,
            )
            assertEquals(Family("Nowak", timeZone = "Europe/Warsaw"), signedIn.family)
            assertEquals("home.nowak.family", settings.serverHost())
        }

    @Test
    fun aFailedSwapStoresNothing() =
        runTest {
            setUp()
            handler = { json("""{"type":"/problems/invalid-code","title":"Invalid","status":400}""", HttpStatusCode.BadRequest) }

            assertEquals(false, signIn())

            assertEquals(emptyMap(), secure.secrets)
            assertNull(tokens.bearerToken())
            assertNull(settings.signedInProfile())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun aFailedSessionLoadAfterTheSwapClearsTheToken() =
        runTest {
            setUp()
            handler = { request ->
                if (request.method == HttpMethod.Post) {
                    json("""{"token":"tok-1","session":${session()}}""")
                } else {
                    respond("", HttpStatusCode.InternalServerError)
                }
            }

            assertEquals(false, signIn())

            assertEquals(emptyMap(), secure.secrets)
            assertNull(tokens.bearerToken())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
            assertTrue(cleaned > 0)
        }

    @Test
    fun aSessionThatIsNotSignedInFails() =
        runTest {
            setUp()
            handler = { request ->
                if (request.method == HttpMethod.Post) {
                    json("""{"token":"tok-1","session":${session()}}""")
                } else {
                    json("""{"signedIn":false,"needsSetup":false,"secondFactorPending":null}""")
                }
            }

            assertEquals(false, signIn())

            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun anUnauthorizedAnswerEndsTheSessionButKeepsTheServer() =
        runTest {
            setUp()
            happyPath()
            signIn()
            handler = { respond("", HttpStatusCode.Unauthorized) }

            assertFailsWith<Exception> { client.get("https://home.nowak.family/api/v1/items") }

            assertEquals(emptyMap(), secure.secrets)
            assertNull(tokens.bearerToken())
            assertNull(settings.signedInProfile())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
            assertEquals("home.nowak.family", settings.serverHost())
            assertEquals(1, cleaned)
        }

    @Test
    fun aSignOutThatCancelsTheRequestWhose401EndedItStillFinishesOnce() =
        runTest {
            setUp()
            happyPath()
            signIn()
            handler = { respond("", HttpStatusCode.Unauthorized) }
            val loads = List(2) { launch { runCatching { client.get("https://home.nowak.family/api/v1/items") } } }
            // As the query cache's clearing cancels the screen's load that got the 401.
            cleaners += SignOutCleaner { loads.forEach { it.cancel() } }

            loads.joinAll()

            assertNull(tokens.bearerToken())
            assertNull(settings.signedInProfile())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
            assertEquals(1, cleaned)
        }

    @Test
    fun signOutEndsTheSessionOnTheServerAndClearsThePhone() =
        runTest {
            setUp()
            happyPath()
            signIn()
            requests.clear()
            var authorization: String? = null
            val inner = handler
            handler = { request ->
                authorization = request.headers[HttpHeaders.Authorization]
                inner(request)
            }

            repository.signOut()

            assertEquals(listOf("DELETE /api/v1/session"), requests)
            assertEquals("Bearer tok-1", authorization)
            assertEquals(emptyMap(), secure.secrets)
            assertEquals(1, cleaned)
            assertNull(settings.signedInProfile())
            assertEquals("home.nowak.family", settings.serverHost())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun signOutOfflineStillClears() =
        runTest {
            setUp()
            happyPath()
            signIn()
            handler = { throw IOException("offline") }

            repository.signOut()

            assertEquals(emptyMap(), secure.secrets)
            assertEquals(1, cleaned)
            assertNull(settings.signedInProfile())
            assertEquals("home.nowak.family", settings.serverHost())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun restoreWithNoServerIsNoServer() =
        runTest {
            setUp()

            repository.restore()

            assertEquals(SessionState.NoServer(), repository.session.value)
        }

    @Test
    fun restoreWithAServerOnlyIsSignedOut() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")

            repository.restore()

            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun restoreWithAServerATokenAndAProfileIsSignedInOffline() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")
            settings.setSignedInProfile("""{"member":{"id":"m1","displayName":"Anna","isAdmin":false},"family":{"name":null}}""")
            tokens.save("tok-1")

            repository.restore()

            assertEquals(
                SessionState.SignedIn(testServer, SignedInMember("m1", "Anna", false), Family(null)),
                repository.session.value,
            )
            assertEquals(emptyList(), requests)
        }

    @Test
    fun restoreWithATokenButNoProfileOrABrokenOneIsSignedOutAndDropsTheToken() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")
            tokens.save("tok-1")

            repository.restore()
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
            assertEquals(emptyMap(), secure.secrets)

            tokens.save("tok-2")
            settings.setSignedInProfile("not json")
            repository.restore()
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
            assertNull(tokens.bearerToken())
        }

    @Test
    fun anAdminStillFinishingTheirSecondStepIsToldSoBySession() =
        runTest {
            setUp()
            val session = signedInSessionJson(secondFactorEnrolmentRequired = true, recoveryCodesRequired = true)
            handler = { request ->
                when ("${request.method.value} ${request.url.encodedPath}") {
                    "POST /api/v1/app-sign-in/token" -> json("""{"token":"tok-1","session":$session}""")
                    "GET /api/v1/session" -> json(session)
                    else -> respond("", HttpStatusCode.NotFound)
                }
            }

            assertTrue(signIn())

            val member = assertIs<SessionState.SignedIn>(repository.session.value).member
            assertTrue(member.secondFactorEnrolmentRequired)
            assertTrue(member.recoveryCodesRequired)
            repository.restore()
            assertTrue(assertIs<SessionState.SignedIn>(repository.session.value).member.recoveryCodesRequired)
        }

    @Test
    fun aColourTheMemberPickedIsTheOneShown() =
        runTest {
            setUp()
            val session = signedInSessionJson(customColour = "\"#3a7bd5\"")
            handler = { request ->
                when ("${request.method.value} ${request.url.encodedPath}") {
                    "POST /api/v1/app-sign-in/token" -> json("""{"token":"tok-1","session":$session}""")
                    "GET /api/v1/session" -> json(session)
                    else -> respond("", HttpStatusCode.NotFound)
                }
            }

            assertTrue(signIn())

            assertEquals("#3a7bd5", assertIs<SessionState.SignedIn>(repository.session.value).member.colour)
        }

    @Test
    fun aProfileKeptBeforeTheSecondStepFlagsStillRestores() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")
            settings.setSignedInProfile(
                """{"member":{"id":"m1","displayName":"Anna","isAdmin":true,"role":"parent","language":"pl","colour":"blue",""" +
                    """"avatarUrl":null},"family":{"name":"Nowak","timeZone":"Europe/Warsaw"}}""",
            )
            tokens.save("tok-1")

            repository.restore()

            val member = assertIs<SessionState.SignedIn>(repository.session.value).member
            assertFalse(member.secondFactorEnrolmentRequired)
            assertFalse(member.recoveryCodesRequired)
        }

    @Test
    fun aSwapCancelledAfterTheTokenWasSavedStillClearsIt() =
        runTest {
            setUp()
            val sessionRequested = CompletableDeferred<Unit>()
            handler = { request ->
                if (request.method == HttpMethod.Post) {
                    json("""{"token":"tok-1","session":${session()}}""")
                } else {
                    sessionRequested.complete(Unit)
                    awaitCancellation()
                }
            }
            repository.chooseServer(testServer)

            val swap = launch { repository.completeSignIn(testServer, "code-1", "verifier-1") }
            sessionRequested.await()
            swap.cancelAndJoin()

            assertEquals(emptyMap(), secure.secrets)
            assertNull(tokens.bearerToken())
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun restoreWithAProfileButNoTokenIsSignedOut() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")
            settings.setSignedInProfile("""{"member":{"id":"m1","displayName":"Anna","isAdmin":false},"family":{"name":null}}""")

            repository.restore()

            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun theProfileSurvivesARestartAfterSignIn() =
        runTest {
            setUp()
            happyPath()
            signIn()

            repository.restore()

            assertIs<SessionState.SignedIn>(repository.session.value)
        }

    @Test
    fun changeServerForgetsTheServerButOffersTheLastOne() =
        runTest {
            setUp()
            repository.chooseServer(testServer)

            repository.changeServer()

            assertNull(settings.serverHost())
            assertEquals(SessionState.NoServer(testServer), repository.session.value)
        }

    @Test
    fun remembersThatSomeoneSignedInAfterSigningOutAndChangingServer() =
        runTest {
            setUp()
            happyPath()
            repository.restore()
            assertFalse(repository.hasSignedIn.value)

            signIn()
            repository.signOut()
            repository.changeServer()

            assertTrue(repository.hasSignedIn.value)
            assertTrue(settings.hasSignedIn())
        }

    @Test
    fun aSessionKeptBeforeTheAppRememberedItCountsAsSignedIn() =
        runTest {
            setUp()
            settings.setServerHost("home.nowak.family")
            settings.setSignedInProfile("""{"member":{"id":"m1","displayName":"Anna","isAdmin":false},"family":{"name":null}}""")
            tokens.save("tok-1")

            repository.restore()

            assertTrue(settings.hasSignedIn())
        }

    @Test
    fun queuedChangesSumsTheCounters() =
        runTest {
            setUp()
            assertEquals(0, repository.queuedChanges())

            counters += QueuedChangesCounter { 2 }
            counters += QueuedChangesCounter { 3 }

            assertEquals(5, repository.queuedChanges())
        }

    private fun googleSignIn(
        googleAnswer: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = {
            json("""{"token":"tok-g","session":${session()}}""")
        },
    ) {
        handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/app-sign-in/google/nonce" -> json("""{"nonce":"nonce-1"}""")
                "POST /api/v1/app-sign-in/google" -> googleAnswer(request)
                "GET /api/v1/session" -> json(session())
                else -> respond("", HttpStatusCode.NotFound)
            }
        }
    }

    @Test
    fun googleAccountSignInSendsThePickedTokenWithItsNonceAndKeepsTheBearerToken() =
        runTest {
            val phone = FakePhoneAccountSignIn()
            setUp(phone)
            var sent: String? = null
            googleSignIn { request ->
                sent = request.body.toByteArray().decodeToString()
                json("""{"token":"tok-g","session":${session()}}""")
            }
            repository.chooseServer(testServer)
            var chosen = 0

            val result = repository.signInWithGoogleAccount(testServer, onAccountChosen = { chosen++ })

            assertEquals(GoogleAccountSignInResult.SignedIn, result)
            assertEquals(1, chosen)
            assertEquals(listOf("nonce-1"), phone.nonces)
            assertEquals(
                listOf("POST /api/v1/app-sign-in/google/nonce", "POST /api/v1/app-sign-in/google", "GET /api/v1/session"),
                requests,
            )
            val body = Json.parseToJsonElement(checkNotNull(sent)).jsonObject
            assertEquals("id-token-1", body["idToken"]?.jsonPrimitive?.content)
            assertEquals("nonce-1", body["nonce"]?.jsonPrimitive?.content)
            assertEquals(mapOf("bearer_token" to "tok-g"), secure.secrets)
            assertEquals(testServer, assertIs<SessionState.SignedIn>(repository.session.value).server)
            assertEquals("home.nowak.family", settings.serverHost())
        }

    @Test
    fun aClosedPickerSendsNothing() =
        runTest {
            val phone = FakePhoneAccountSignIn().apply { answer = PhoneAccountSignInResult.Cancelled }
            setUp(phone)
            googleSignIn()
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.Cancelled, repository.signInWithGoogleAccount(testServer))

            assertEquals(listOf("POST /api/v1/app-sign-in/google/nonce"), requests)
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun aPhoneWithNoGoogleAccountSaysSo() =
        runTest {
            setUp(FakePhoneAccountSignIn().apply { answer = PhoneAccountSignInResult.NoAccount })
            googleSignIn()
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.NoAccount, repository.signInWithGoogleAccount(testServer))
        }

    @Test
    fun aFailedPickerFails() =
        runTest {
            setUp(FakePhoneAccountSignIn().apply { answer = PhoneAccountSignInResult.Failed })
            googleSignIn()
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.Failed, repository.signInWithGoogleAccount(testServer))
        }

    @Test
    fun noNonceShowsNoPicker() =
        runTest {
            val phone = FakePhoneAccountSignIn()
            setUp(phone)
            handler = {
                respond("""{"type":"/problems/not-found","title":"Not found","status":404}""", HttpStatusCode.NotFound, problemJsonHeaders)
            }
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.Failed, repository.signInWithGoogleAccount(testServer))

            assertEquals(emptyList(), phone.nonces)
        }

    @Test
    fun aRefusedTokenStoresNothing() =
        runTest {
            setUp(FakePhoneAccountSignIn())
            googleSignIn {
                respond(
                    """{"type":"/problems/sign-in-failed","title":"Sign-in failed","status":401}""",
                    HttpStatusCode.Unauthorized,
                    problemJsonHeaders,
                )
            }
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.Failed, repository.signInWithGoogleAccount(testServer))

            assertEquals(emptyMap(), secure.secrets)
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun anAccountWithASecondFactorIsToldSo() =
        runTest {
            setUp(FakePhoneAccountSignIn())
            googleSignIn {
                respond(
                    """{"type":"/problems/second-factor-required","title":"Second factor required","status":403}""",
                    HttpStatusCode.Forbidden,
                    problemJsonHeaders,
                )
            }
            repository.chooseServer(testServer)

            assertEquals(GoogleAccountSignInResult.SecondFactorRequired, repository.signInWithGoogleAccount(testServer))

            assertEquals(emptyMap(), secure.secrets)
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    private suspend fun offers(providers: MockRequestHandleScope.() -> HttpResponseData): Boolean {
        handler = { request ->
            if (request.url.encodedPath == "/api/v1/sso/providers") providers() else respond("", HttpStatusCode.NotFound)
        }
        return repository.offersGoogleAccountSignIn(testServer)
    }

    @Test
    fun googleAccountSignInIsOfferedOnlyWhenTheServerSaysSo() =
        runTest {
            setUp(FakePhoneAccountSignIn())

            assertTrue(offers { json("""{"providers":[],"googleAccountSignIn":true}""") })
            assertFalse(offers { json("""{"providers":[],"googleAccountSignIn":false}""") })
            // A server older than the field leaves it out.
            assertFalse(offers { json("""{"providers":[]}""") })
            assertFalse(offers { respond("", HttpStatusCode.InternalServerError) })
            assertFalse(offers { throw IOException("offline") })
        }

    @Test
    fun aBuildWithoutThePickerNeverAsks() =
        runTest {
            setUp(FakePhoneAccountSignIn(isAvailable = false))

            assertFalse(offers { json("""{"providers":[],"googleAccountSignIn":true}""") })

            assertEquals(emptyList(), requests)
        }

    private fun passkeySignIn(
        passkeyAnswer: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = {
            json("""{"token":"tok-p","session":${session()}}""")
        },
    ) {
        handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/app-sign-in/passkey/options" -> json("""{"options":$PASSKEY_OPTIONS}""")
                "POST /api/v1/app-sign-in/passkey" -> passkeyAnswer(request)
                "GET /api/v1/session" -> json(session())
                else -> respond("", HttpStatusCode.NotFound)
            }
        }
    }

    @Test
    fun passkeySignInSendsThePasskeysAnswerWholeAndKeepsTheBearerToken() =
        runTest {
            setUp()
            var sent: String? = null
            passkeySignIn { request ->
                sent = request.body.toByteArray().decodeToString()
                json("""{"token":"tok-p","session":${session()}}""")
            }
            repository.chooseServer(testServer)
            var chosen = 0

            val result = repository.signInWithPasskey(testServer, onPasskeyChosen = { chosen++ })

            assertEquals(PasskeySignInResult.SignedIn, result)
            assertEquals(1, chosen)
            // The server's options reach the prompt as it wrote them, fields the generated models lack too.
            assertEquals(listOf(Json.parseToJsonElement(PASSKEY_OPTIONS)), passkeyPrompt.asked.map(Json::parseToJsonElement))
            assertEquals(
                listOf("POST /api/v1/app-sign-in/passkey/options", "POST /api/v1/app-sign-in/passkey", "GET /api/v1/session"),
                requests,
            )
            val body = Json.parseToJsonElement(checkNotNull(sent)).jsonObject
            assertEquals(Json.parseToJsonElement(FakePasskeyPrompt.ANSWER), body["response"])
            assertEquals(mapOf("bearer_token" to "tok-p"), secure.secrets)
            assertEquals(testServer, assertIs<SessionState.SignedIn>(repository.session.value).server)
            assertEquals("home.nowak.family", settings.serverHost())
        }

    @Test
    fun aClosedPasskeyPromptSendsNothingMore() =
        runTest {
            setUp()
            passkeyPrompt.answer = PasskeyPromptResult.Cancelled
            passkeySignIn()
            repository.chooseServer(testServer)

            assertEquals(PasskeySignInResult.Cancelled, repository.signInWithPasskey(testServer))

            assertEquals(listOf("POST /api/v1/app-sign-in/passkey/options"), requests)
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun aPhoneWherePasskeysCantWorkHandsOffToTheBrowser() =
        runTest {
            setUp()
            passkeyPrompt.answer = PasskeyPromptResult.Unavailable
            passkeySignIn()
            repository.chooseServer(testServer)

            assertEquals(PasskeySignInResult.HandOff, repository.signInWithPasskey(testServer))

            assertEquals(listOf("POST /api/v1/app-sign-in/passkey/options"), requests)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aServerThatDoesntTrustTheAppHandsOffWithoutAsking() =
        runTest {
            setUp()
            serverMeta.value = ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = false)
            passkeySignIn()
            repository.chooseServer(testServer)

            assertEquals(PasskeySignInResult.HandOff, repository.signInWithPasskey(testServer))

            assertEquals(emptyList(), requests)
            assertEquals(emptyList(), passkeyPrompt.asked)
        }

    @Test
    fun noPasskeyOptionsShowNoPrompt() =
        runTest {
            setUp()
            handler = { throw IOException("offline") }
            repository.chooseServer(testServer)

            assertEquals(PasskeySignInResult.Failed, repository.signInWithPasskey(testServer))

            assertEquals(emptyList(), passkeyPrompt.asked)
        }

    @Test
    fun aRefusedPasskeyStoresNothing() =
        runTest {
            setUp()
            passkeySignIn {
                respond(
                    """{"type":"/problems/sign-in-failed","title":"Sign-in failed","status":401}""",
                    HttpStatusCode.Unauthorized,
                    problemJsonHeaders,
                )
            }
            repository.chooseServer(testServer)

            assertEquals(PasskeySignInResult.Failed, repository.signInWithPasskey(testServer))

            assertEquals(emptyMap(), secure.secrets)
            assertEquals(SessionState.SignedOut(testServer), repository.session.value)
        }

    @Test
    fun passkeySignInIsOfferedOnlyWhenTheServerTrustsTheApp() =
        runTest {
            setUp()
            val offered = mutableListOf<Boolean>()
            val collecting = launch { repository.offersPasskeySignIn.collect { offered += it } }
            testScheduler.runCurrent()

            serverMeta.value = ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = false)
            testScheduler.runCurrent()
            serverMeta.value = null
            testScheduler.runCurrent()
            collecting.cancelAndJoin()

            assertEquals(listOf(true, false), offered)
        }

    private companion object {
        const val PASSKEY_OPTIONS = """{"challenge":"chal-1","rpId":"home.nowak.family","userVerification":"required","timeout":300000}"""
        const val REDIRECT = "com.notnullsoft.nothomealone:/app-sign-in"
    }
}
