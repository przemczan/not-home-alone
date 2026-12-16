package com.nothomealone

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.di.appModule
import com.nothomealone.di.platformModule
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.ui.components.hasRole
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
import kotlin.test.assertNotNull

// On the desktop JVM: commonTest also runs as Android host tests, where Compose UI tests need a device
// (docs/mobile-app/decisions/0010-testing.md). Koin holds the app's real modules, with the server
// answered by a MockEngine and the settings in a fresh temporary file for each test.
@OptIn(ExperimentalTestApi::class)
class AppTest {
    private lateinit var koin: Koin

    /** The API versions the server's `/api/meta` lists. */
    private var serverApiVersions = listOf("v1")

    @BeforeTest
    fun startTheAppsModules() {
        val server =
            module {
                single<HttpClientEngine> {
                    MockEngine { request ->
                        if (request.url.encodedPath == "/api/meta") {
                            val versions = serverApiVersions.joinToString(",") { """{"version":"$it"}""" }
                            respond(
                                """{"apiVersions":[$versions],"release":"1.4.2"}""",
                                HttpStatusCode.OK,
                                headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString()),
                            )
                        } else {
                            respond("", HttpStatusCode.NoContent)
                        }
                    }
                }
            }
        koin = startKoin { modules(module { single { testAppInfo } }, platformModule, appModule, server) }.koin
    }

    @AfterTest
    fun stopTheAppsModules() {
        stopKoin()
    }

    private fun saveServer() = runBlocking { koin.get<DeviceSettings>().setServerHost("home.nowak.family") }

    private fun signIn(isAdmin: Boolean = false) =
        runBlocking {
            saveServer()
            koin.get<BearerTokenStore>().save("token-1")
            koin.get<DeviceSettings>().setSignedInProfile(
                """{"member":{"id":"m1","displayName":"Anna Nowak","isAdmin":$isAdmin},"family":{"name":"Nowakowie"}}""",
            )
        }

    private fun ComposeUiTest.waitFor(matcher: SemanticsMatcher) {
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty() }
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    @Test
    fun withNoServerSavedItAsksForTheAddress() =
        runComposeUiTest {
            setContent { App() }

            waitFor(hasText("Your family's server") and isHeading())
            onNode(hasText("Server address")).assertIsDisplayed()
        }

    @Test
    fun withAServerSavedItOffersToSignIn() =
        runComposeUiTest {
            saveServer()
            setContent { App() }

            waitFor(button("Sign in in your browser"))
            onNode(hasText("home.nowak.family")).assertIsDisplayed()
        }

    @Test
    fun signedInItOpensHomeAndSignsOut() =
        runComposeUiTest {
            signIn()
            setContent { App() }

            waitFor(hasText("Signed in as Anna Nowak"))
            clickOnUiThread(button("Sign out"))

            waitFor(button("Sign in in your browser"))
        }

    @Test
    fun aNewerServerCoversEverythingWithUpdateTheApp() =
        runComposeUiTest {
            serverApiVersions = listOf("v2")
            saveServer()
            setContent { App() }

            waitFor(hasText("Update the app") and isHeading())
            onNode(button("Download the update")).assertIsDisplayed()
            onNode(button("Sign in in your browser")).assertDoesNotExist()
        }

    @Test
    fun anOlderServerOffersAnAdminItsUpdatesPage() =
        runComposeUiTest {
            serverApiVersions = listOf("v0")
            signIn(isAdmin = true)
            setContent { App() }

            waitFor(hasText("The server needs an update") and isHeading())
            onNode(button("Open the server's updates page")).assertIsDisplayed()
        }

    @Test
    fun releaseBuildHasNoComponentCatalogue() =
        runComposeUiTest {
            signIn()
            setContent { App() }

            waitFor(hasText("Signed in as Anna Nowak"))
            onNode(button("Component catalogue")).assertDoesNotExist()
        }

    @Test
    fun debugToolsOpenTheComponentCatalogue() =
        runComposeUiTest {
            signIn()
            setContent { App(debugTools = true) }

            waitFor(button("Component catalogue"))
            clickOnUiThread(button("Component catalogue"))

            onNode(hasText("Components") and isHeading()).assertIsDisplayed()
        }

    // Clicked on the UI thread, as a tap is: performClick runs it on the test's thread, where
    // NavController's lifecycle updates refuse to run ("must be called on the main thread").
    private fun ComposeUiTest.clickOnUiThread(matcher: SemanticsMatcher) {
        val click =
            assertNotNull(
                onNode(matcher)
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsActions.OnClick)
                    ?.action,
            )
        runOnUiThread { click() }
    }
}
