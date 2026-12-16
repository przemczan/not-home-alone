package com.nothomealone.auth

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import com.nothomealone.data.api.TokenProvider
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
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.io.IOException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okio.Path.Companion.toPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue

class AuthRepositoryTest {
    private val directory = Files.createTempDirectory("auth-repository-test")
    private var storeCount = 0
    private val requests = mutableListOf<String>()
    private val secure = FakeSecureStore()
    private val tokens = BearerTokenStore(secure)
    private var cleaned = 0
    private var handler: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = { respond("", HttpStatusCode.NotFound) }
    private val counters = mutableListOf<QueuedChangesCounter>()
    private lateinit var settings: DeviceSettings
    private lateinit var repository: AuthRepository
    private lateinit var dataStore: DataStore<Preferences>
    private lateinit var client: HttpClient

    private val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private fun TestScope.setUp() {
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
                signOutCleaners = { listOf(tokens, SignOutCleaner { cleaned++ }) },
                queuedChangesCounters = { counters },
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
            assertEquals(Family("Nowak"), signedIn.family)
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
    fun queuedChangesSumsTheCounters() =
        runTest {
            setUp()
            assertEquals(0, repository.queuedChanges())

            counters += QueuedChangesCounter { 2 }
            counters += QueuedChangesCounter { 3 }

            assertEquals(5, repository.queuedChanges())
        }

    private companion object {
        const val REDIRECT = "https://notnullsoft.pl/nothomealone/app-sign-in"
    }
}
