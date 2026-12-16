package com.nothomealone.auth

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.version.VersionGate
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.headersOf
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okio.Path.Companion.toPath
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNull

@OptIn(ExperimentalCoroutinesApi::class)
class SignInViewModelTest {
    private val directory = Files.createTempDirectory("sign-in-view-model-test")
    private val redirect = testAppInfo.appSignInRedirectUri
    private val opened = mutableListOf<String>()
    private var browserWorks = true
    private var swapStatus = HttpStatusCode.OK
    private val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
    private val inbox = AppLinkInbox()
    private val secure = FakeSecureStore()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return browserWorks
            }

            override fun openExternally(url: String) = browserWorks
        }

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.viewModel(): SignInViewModel {
        val tokens = BearerTokenStore(secure)
        val client =
            testApiClient(tokenProvider = { tokens.bearerToken() }) { request ->
                when (request.url.encodedPath) {
                    "/api/v1/app-sign-in/token" -> {
                        if (swapStatus == HttpStatusCode.OK) {
                            respond("""{"token":"tok-1","session":${signedInSessionJson()}}""", headers = json)
                        } else {
                            respond("", swapStatus)
                        }
                    }

                    "/api/v1/session" -> {
                        respond(signedInSessionJson(), headers = json)
                    }

                    else -> {
                        respond("", HttpStatusCode.NotFound)
                    }
                }
            }
        val settings =
            DeviceSettings(
                PreferenceDataStoreFactory.createWithPath(scope = backgroundScope) {
                    directory.resolve("settings.preferences_pb").toString().toPath()
                },
            )
        val repository =
            AuthRepository(client, tokens, settings, redirect, signOutCleaners = { listOf(tokens) })
        repository.chooseServer(testServer)
        return SignInViewModel(
            SavedStateHandle(),
            repository,
            AppSignIn(redirect),
            browser,
            inbox,
            VersionGate(MetaCheck(client)),
        ).also { it.uiState.first { state -> state != null } }
    }

    private fun Url.state() = checkNotNull(parameters["state"])

    private fun returnUri(
        state: String,
        code: String = "code-1",
    ) = "$redirect?code=$code&state=$state"

    private val SignInViewModel.step get() = uiState.value?.step

    @Test
    fun signInOpensTheServersPageInTheBrowser() =
        runTest {
            val model = viewModel()

            model.onSignIn()

            val url = Url(opened.single())
            assertEquals("home.nowak.family", url.host)
            assertEquals("/app-sign-in", url.encodedPath)
            assertEquals("S256", url.parameters["code_challenge_method"])
            assertEquals(SignInStep.Ready, model.step)
        }

    @Test
    fun theRightReturnSignsIn() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver(returnUri(Url(opened.single()).state()))

            // Signed in, the view model has no sign-in left to show.
            model.uiState.first { it == null }
            assertEquals(mapOf("bearer_token" to "tok-1"), secure.secrets)
        }

    @Test
    fun aWrongStateFails() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver(returnUri("not-the-state"))

            assertEquals(SignInStep.Failed, model.step)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aDeniedReturnFails() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver("$redirect?error=access_denied&state=${Url(opened.single()).state()}")

            assertEquals(SignInStep.Failed, model.step)
        }

    @Test
    fun aFailedSwapFails() =
        runTest {
            swapStatus = HttpStatusCode.BadRequest
            val model = viewModel()
            model.onSignIn()

            inbox.deliver(returnUri(Url(opened.single()).state()))
            model.uiState.first { it?.step == SignInStep.Failed }

            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aReturnWithNoSignInStartedFails() =
        runTest {
            val model = viewModel()

            inbox.deliver(returnUri("anything"))

            assertEquals(SignInStep.Ready, model.step)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun otherLinksAreIgnored() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver("https://notnullsoft.pl/nothomealone/elsewhere")

            assertEquals(SignInStep.Ready, model.step)
        }

    @Test
    fun noBrowserFails() =
        runTest {
            browserWorks = false
            val model = viewModel()

            model.onSignIn()

            assertEquals(SignInStep.Failed, model.step)
        }

    @Test
    fun tryAgainMakesANewChallengeAndState() =
        runTest {
            val model = viewModel()
            model.onSignIn()
            inbox.deliver(returnUri("wrong"))
            assertEquals(SignInStep.Failed, model.step)

            model.onSignIn()

            assertEquals(2, opened.size)
            val first = Url(opened[0])
            val second = Url(opened[1])
            assertNotEquals(first.state(), second.state())
            assertNotEquals(first.parameters["code_challenge"], second.parameters["code_challenge"])
            assertEquals(SignInStep.Ready, model.step)
            assertNull(secure.secrets["bearer_token"])
        }
}
