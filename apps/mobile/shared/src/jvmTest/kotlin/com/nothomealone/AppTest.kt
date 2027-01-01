package com.nothomealone

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.AppLinkInbox
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.BearerTokenStore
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
import org.koin.core.context.stopKoin
import org.koin.dsl.module
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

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
        koin = startAppModules(server)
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

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    @Test
    fun withNoServerSavedItAsksForTheAddress() =
        runComposeUiTest {
            setContent { App() }

            waitFor(hasText("Your server") and isHeading())
            onNode(hasText("Server address")).assertIsDisplayed()
        }

    @Test
    fun withAServerSavedItOffersToSignIn() =
        runComposeUiTest {
            saveServer()
            setContent { App() }

            waitFor(button("Continue in your browser"))
            onNode(hasText("home.nowak.family") and hasRole(Role.Button)).assertIsDisplayed()
        }

    private val serverLink = "com.notnullsoft.nothomealone:/server-address?address=home.nowak.family%3A8443"

    private fun open(link: String) = koin.get<AppLinkInbox>().deliver(link)

    private fun addressField(address: String) = hasContentDescription("Server address") and hasText(address)

    @Test
    fun aServerLinkFillsInTheAddressAndWaitsForContinue() =
        runComposeUiTest {
            // The link starts the app, before anything reads it.
            open(serverLink)
            setContent { App() }

            waitFor(addressField("home.nowak.family:8443"))
            onNode(hasText("From the link you opened.", substring = true)).assertIsDisplayed()
            assertNull(runBlocking { koin.get<DeviceSettings>().serverHost() })

            clickOnUiThread(button("Continue"))
            waitFor(button("Continue in your browser"))
            onNode(hasText("Welcome") and isHeading()).assertIsDisplayed()
        }

    @Test
    fun signedOutALinkToAnotherServerAsksForItAndKeepsTheSavedOne() =
        runComposeUiTest {
            saveServer()
            setContent { App() }
            waitFor(button("Continue in your browser"))

            open("com.notnullsoft.nothomealone:/server-address?address=home.nowak.family")
            waitForIdle()
            onNode(button("Continue in your browser")).assertIsDisplayed()

            open(serverLink)
            waitFor(addressField("home.nowak.family:8443"))
            assertEquals("home.nowak.family", runBlocking { koin.get<DeviceSettings>().serverHost() })
        }

    @Test
    fun signedInAServerLinkDoesNothingEvenAfterSigningOut() =
        runComposeUiTest {
            signIn()
            setContent { App() }
            waitFor(hasText(", Anna", substring = true) and isHeading())

            open(serverLink)
            waitForIdle()
            runBlocking { koin.get<AuthRepository>().signOut() }

            waitFor(button("Continue in your browser"))
            onNode(hasText("Welcome back") and isHeading()).assertIsDisplayed()
        }

    @Test
    fun signedInItOpensTodayAndSignsOutFromProfile() =
        runComposeUiTest {
            signIn()
            setContent { App() }

            waitFor(hasText(", Anna", substring = true) and isHeading())
            // The server lists no modules here.
            waitFor(hasText("Today didn't load"))
            openMore()
            clickOnUiThread(memberRow)
            // The server has no profile to give here: Sign out can't depend on it, so the options have it.
            waitFor(hasContentDescription("More options"))
            clickOnUiThread(hasContentDescription("More options"))
            waitFor(button("Sign out"))
            clickOnUiThread(button("Sign out"))
            waitFor(hasText("Sign out on this phone?"))
            clickOnUiThread(button("Sign out"))

            waitFor(button("Continue in your browser"))
        }

    @Test
    fun aNewerServerCoversEverythingWithUpdateTheApp() =
        runComposeUiTest {
            serverApiVersions = listOf("v2")
            saveServer()
            setContent { App() }

            waitFor(hasText("Update the app") and isHeading())
            onNode(button("Download the update")).assertIsDisplayed()
            onNode(button("Continue in your browser")).assertDoesNotExist()
        }

    @Test
    fun anOlderServerOffersAnAdminItsUpdatesPage() =
        runComposeUiTest {
            serverApiVersions = listOf("v0")
            signIn(isAdmin = true)
            setContent { App() }

            waitFor(hasText("Update the server") and isHeading())
            onNode(button("Update it on the web")).assertIsDisplayed()

            // Another server needs this one's session to end first, which asks as signing out does.
            clickOnUiThread(button("Change the server"))
            waitFor(hasText("Sign out on this phone?"))
            clickOnUiThread(button("Sign out"))
            waitFor(hasText("Your server") and isHeading())
        }

    @Test
    fun releaseBuildHasNoComponentCatalogue() =
        runComposeUiTest {
            signIn()
            setContent { App() }

            openMore()
            onNode(memberRow).assertIsDisplayed()
            onNode(button("Component catalogue")).assertDoesNotExist()
        }

    @Test
    fun debugToolsOpenTheComponentCatalogue() =
        runComposeUiTest {
            signIn()
            setContent { App(debugTools = true) }

            openMore()
            clickOnUiThread(button("Component catalogue"))

            onNode(hasText("Components") and isHeading()).assertIsDisplayed()
        }

    private val memberRow = button("Anna Nowak")

    private fun ComposeUiTest.openMore() {
        val more = hasText("More") and hasRole(Role.Tab)
        waitFor(more)
        clickOnUiThread(more)
        waitFor(memberRow)
    }
}
