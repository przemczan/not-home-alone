package com.nothomealone.profile

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.auth.FakeSecureStore
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SignOutCleaner
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.data.api.TokenProvider
import com.nothomealone.data.api.testApiClient
import com.nothomealone.platform.DeviceSettings
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CoroutineScope
import okio.Path.Companion.toPath
import java.nio.file.Path
import java.util.UUID
import java.util.concurrent.CopyOnWriteArrayList

/** One request the fixture's server saw, with its body as text. */
data class SeenRequest(
    val method: String,
    val path: String,
    val body: String,
    val headers: Map<String, String>,
    val contentType: String?,
)

/**
 * A real [AuthRepository] signed in on `home.example` against a mock server, whose other requests
 * [handler] answers and [requests] records. Anna is an admin unless [isAdmin] says not.
 */
class SignedInFixture(
    scope: CoroutineScope,
    directory: Path,
    val counters: MutableList<QueuedChangesCounter> = mutableListOf(),
    isAdmin: Boolean = true,
) {
    val server: ServerAddress = checkNotNull(ServerAddress.fromSaved("home.example"))

    // The mock server answers on parallel threads.
    val requests = CopyOnWriteArrayList<SeenRequest>()

    /** The session's second-step flags, which `GET /api/v1/session` answers with as they are now. */
    var secondFactorEnrolmentRequired = false
    var recoveryCodesRequired = false
    var handler: suspend MockRequestHandleScope.(HttpRequestData) -> HttpResponseData = { respond("", HttpStatusCode.NotFound) }
    val jsonHeaders = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())

    private val tokens = BearerTokenStore(FakeSecureStore())
    val client: HttpClient =
        testApiClient(tokenProvider = TokenProvider { tokens.bearerToken() }) { request ->
            requests +=
                SeenRequest(
                    method = request.method.value,
                    path = request.url.encodedPath,
                    body = request.body.toByteArray().decodeToString(),
                    contentType = request.body.contentType?.toString(),
                    headers = request.headers.entries().associate { it.key to it.value.joinToString() },
                )
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/app-sign-in/token" -> {
                    respond(
                        """{"token":"tok-1","session":${signedInSessionJson(
                            isAdmin = isAdmin,
                            secondFactorEnrolmentRequired = secondFactorEnrolmentRequired,
                            recoveryCodesRequired = recoveryCodesRequired,
                        )}}""",
                        headers = jsonHeaders,
                    )
                }

                "GET /api/v1/session" -> {
                    respond(
                        signedInSessionJson(
                            isAdmin = isAdmin,
                            secondFactorEnrolmentRequired = secondFactorEnrolmentRequired,
                            recoveryCodesRequired = recoveryCodesRequired,
                        ),
                        headers = jsonHeaders,
                    )
                }

                "DELETE /api/v1/session" -> {
                    respond(
                        """{"signedIn":false,"needsSetup":false,"secondFactorPending":null}""",
                        headers = jsonHeaders,
                    )
                }

                else -> {
                    handler(request)
                }
            }
        }

    val auth: AuthRepository =
        AuthRepository(
            httpClient = client,
            tokenStore = tokens,
            deviceSettings =
                DeviceSettings(
                    PreferenceDataStoreFactory.createWithPath(scope = scope) {
                        directory.resolve("settings-${UUID.randomUUID()}.preferences_pb").toString().toPath()
                    },
                ),
            redirectUri = "com.notnullsoft.nothomealone:/app-sign-in",
            signOutCleaners = { listOf(tokens, SignOutCleaner { }) },
            queuedChangesCounters = { counters },
        )

    suspend fun signIn() {
        auth.chooseServer(server)
        check(auth.completeSignIn(server, "code-1", "verifier-1")) { "The fixture's sign-in failed" }
        requests.clear()
    }
}
