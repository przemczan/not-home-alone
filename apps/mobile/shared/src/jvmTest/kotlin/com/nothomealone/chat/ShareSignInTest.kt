package com.nothomealone.chat

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.App
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.di.appModule
import com.nothomealone.di.platformModule
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.ui.components.hasRole
import com.nothomealone.waitFor
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.runBlocking
import org.koin.core.Koin
import org.koin.core.context.startKoin
import org.koin.core.context.stopKoin
import org.koin.dsl.module
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * A share that comes while signed out (design 7.8): it waits in the [ShareInbox] through the sign-in, and
 * the signed-in shell then shows Send to for it. On the desktop JVM with the app's real modules and the
 * server answered by a MockEngine, as in AppTest.
 */
@OptIn(ExperimentalTestApi::class)
class ShareSignInTest {
    private lateinit var koin: Koin

    @BeforeTest
    fun startTheAppsModules() {
        val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
        // Anna reads the app in English here, so the screen's words are the English ones.
        val session = signedInSessionJson().replace("\"language\":\"pl\"", "\"language\":\"en\"")
        val server =
            module {
                single<HttpClientEngine> {
                    MockEngine { request ->
                        when ("${request.method.value} ${request.url.encodedPath}") {
                            "GET /api/meta" -> respond("""{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}""", HttpStatusCode.OK, json)
                            "POST /api/v1/app-sign-in/token" -> respond("""{"token":"tok-1","session":$session}""", HttpStatusCode.OK, json)
                            "GET /api/v1/session" -> respond(session, HttpStatusCode.OK, json)
                            "GET /api/v1/modules" -> respond(MODULES, HttpStatusCode.OK, json)
                            else -> respond("", HttpStatusCode.NoContent)
                        }
                    }
                }
            }
        koin = startKoin { modules(module { single { testAppInfo } }, platformModule, appModule, server) }.koin
        runBlocking { koin.get<DeviceSettings>().setServerHost("home.nowak.family") }
    }

    @AfterTest
    fun stopTheAppsModules() {
        stopKoin()
    }

    @Test
    fun aShareWaitsThroughTheSignInThenSendToShowsIt() =
        runComposeUiTest {
            val inbox = koin.get<ShareInbox>()
            val share = SharedContent.of(emptyList(), "https://family.example/recipe")!!
            inbox.deliver(share)
            setContent { App() }

            waitFor(hasText("Sign in in your browser") and hasRole(Role.Button))
            assertEquals(share, inbox.pending.value)

            val auth = koin.get<AuthRepository>()
            val signedOut = auth.session.value as SessionState.SignedOut
            assertTrue(runBlocking { auth.completeSignIn(signedOut.server, "code-1", "verifier-1") })

            waitFor(hasText("Share") and isHeading())
            waitFor(hasText("SEND TO") and isHeading())
            waitFor(hasSetTextAction() and hasText("https://family.example/recipe"))
            // Send to has it now; it leaves the inbox once sent or closed.
            assertEquals(share, inbox.pending.value)
        }

    private companion object {
        val MODULES = """{"modules":[{"key":"${ModuleKeys.CHAT}","on":true,"requires":[],"permission":"edit"}]}"""
    }
}
