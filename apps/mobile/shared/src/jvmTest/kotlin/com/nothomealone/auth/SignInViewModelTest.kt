package com.nothomealone.auth

import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.auth.passkeys.FakePasskeyPrompt
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPromptResult
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.ui.StartedViewModels
import com.nothomealone.version.VersionGate
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import okio.Path.Companion.toPath
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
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
    private val requested = CopyOnWriteArrayList<String>()
    private var phone = FakePhoneAccountSignIn()
    private var providers = """{"providers":[],"googleAccountSignIn":true}"""
    private var googleAnswer: Pair<HttpStatusCode, String>? = null
    private val passkeyPrompt = FakePasskeyPrompt()
    private val serverMeta = MutableStateFlow<ApiMeta?>(ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = true))
    private var passkeyAnswerStatus = HttpStatusCode.OK

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return browserWorks
            }

            override fun openExternally(url: String) = browserWorks
        }

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.viewModel(): SignInViewModel {
        val tokens = BearerTokenStore(secure)
        val client =
            testApiClient(tokenProvider = { tokens.bearerToken() }) { request ->
                requested += request.url.encodedPath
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

                    "/api/v1/sso/providers" -> {
                        respond(providers, headers = json)
                    }

                    "/api/v1/app-sign-in/google/nonce" -> {
                        respond("""{"nonce":"nonce-1"}""", headers = json)
                    }

                    "/api/v1/app-sign-in/google" -> {
                        val (status, problemType) = googleAnswer ?: (HttpStatusCode.OK to "")
                        if (status == HttpStatusCode.OK) {
                            respond("""{"token":"tok-g","session":${signedInSessionJson()}}""", headers = json)
                        } else {
                            respond("""{"type":"$problemType","title":"No","status":${status.value}}""", status, problemJsonHeaders)
                        }
                    }

                    "/api/v1/app-sign-in/passkey/options" -> {
                        respond("""{"options":{"challenge":"chal-1","rpId":"home.nowak.family"}}""", headers = json)
                    }

                    "/api/v1/app-sign-in/passkey" -> {
                        if (passkeyAnswerStatus == HttpStatusCode.OK) {
                            respond("""{"token":"tok-p","session":${signedInSessionJson()}}""", headers = json)
                        } else {
                            val problem = """{"type":"/problems/sign-in-failed","title":"No","status":${passkeyAnswerStatus.value}}"""
                            respond(problem, passkeyAnswerStatus, problemJsonHeaders)
                        }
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
            AuthRepository(
                client,
                tokens,
                settings,
                redirect,
                signOutCleaners = { listOf(tokens) },
                phoneAccountSignIn = phone,
                nativePasskeys = NativePasskeys(passkeyPrompt, serverMeta),
            )
        repository.chooseServer(testServer)
        return SignInViewModel(
            SavedStateHandle(),
            repository,
            AppSignIn(redirect),
            browser,
            inbox,
            VersionGate(MetaCheck(client)),
        ).also { model ->
            viewModels.add(model)
            // Whether to offer "Continue with Google" is asked of the server in the background, and its
            // answer comes back on the HTTP client's thread. Until it has, uiState is updated from that
            // thread too, so a step set meanwhile could be read before uiState had it: wait for the answer,
            // after which everything the view model does runs on the test's thread.
            val offersGoogle = phone.isAvailable && """"googleAccountSignIn":true""" in providers
            model.uiState.first { state -> state != null && state.googleAccountSignIn == offersGoogle }
        }
    }

    private fun Url.state() = checkNotNull(parameters["state"])

    private fun returnUri(
        state: String,
        code: String = "code-1",
    ) = "$redirect?code=$code&state=$state"

    private val SignInViewModel.step get() = uiState.value?.step

    /** The step the view model reaches once what it was handed is handled: uiState is also fed from other threads. */
    private suspend fun SignInViewModel.awaitStep(step: SignInStep) = uiState.first { it?.step == step }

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

            val works = mutableListOf<SignInWork>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) {
                model.uiState.filterNotNull().collect { if (it.step == SignInStep.Finishing) works += it.work }
            }

            inbox.deliver(returnUri(Url(opened.single()).state()))

            // Signed in, the view model has no sign-in left to show.
            model.uiState.first { it == null }
            assertEquals(mapOf("bearer_token" to "tok-1"), secure.secrets)
            assertEquals(listOf(SignInWork.LinkingPhone, SignInWork.GettingSession), works.distinct())
        }

    @Test
    fun aWrongStateFails() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver(returnUri("not-the-state"))

            model.awaitStep(SignInStep.Failed)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aDeniedReturnFails() =
        runTest {
            val model = viewModel()
            model.onSignIn()

            inbox.deliver("$redirect?error=access_denied&state=${Url(opened.single()).state()}")

            model.awaitStep(SignInStep.Failed)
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

            inbox.deliver("com.notnullsoft.nothomealone:/elsewhere")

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
            model.awaitStep(SignInStep.Failed)

            model.onSignIn()

            assertEquals(2, opened.size)
            val first = Url(opened[0])
            val second = Url(opened[1])
            assertNotEquals(first.state(), second.state())
            assertNotEquals(first.parameters["code_challenge"], second.parameters["code_challenge"])
            assertEquals(SignInStep.Ready, model.step)
            assertNull(secure.secrets["bearer_token"])
        }

    private suspend fun SignInViewModel.offeringGoogle() = uiState.first { it?.googleAccountSignIn == true }

    @Test
    fun aServerThatOffersItShowsContinueWithGoogle() =
        runTest {
            val model = viewModel()

            model.offeringGoogle()

            assertEquals(1, requested.count { it == "/api/v1/sso/providers" })
        }

    @Test
    fun aBuildWithoutThePickerNeverOffersIt() =
        runTest {
            phone = FakePhoneAccountSignIn(isAvailable = false)
            val model = viewModel()

            assertEquals(false, model.uiState.value?.googleAccountSignIn)
            assertFalse("/api/v1/sso/providers" in requested)
        }

    @Test
    fun continueWithGoogleSignsIn() =
        runTest {
            val model = viewModel()
            model.offeringGoogle()

            model.onSignInWithGoogle()

            model.uiState.first { it == null }
            assertEquals(listOf("nonce-1"), phone.nonces)
            assertEquals(mapOf("bearer_token" to "tok-g"), secure.secrets)
            assertEquals(emptyList(), opened)
        }

    @Test
    fun closingThePickerReturnsToReadySilently() =
        runTest {
            val gate = CompletableDeferred<PhoneAccountSignInResult>()
            phone.gate = gate
            val model = viewModel()
            model.offeringGoogle()

            model.onSignInWithGoogle()
            phone.shown.await()
            gate.complete(PhoneAccountSignInResult.Cancelled)

            val state = checkNotNull(model.uiState.value)
            assertEquals(SignInStep.Ready, state.step)
            assertNull(state.notice)
            assertEquals(emptyList(), opened)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aRefusedAccountFails() =
        runTest {
            googleAnswer = HttpStatusCode.Unauthorized to "/problems/sign-in-failed"
            val model = viewModel()
            model.offeringGoogle()

            model.onSignInWithGoogle()

            model.uiState.first { it?.step == SignInStep.Failed }
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun anAccountWithASecondFactorGoesOnInTheBrowser() =
        runTest {
            googleAnswer = HttpStatusCode.Forbidden to "/problems/second-factor-required"
            val model = viewModel()
            model.offeringGoogle()

            model.onSignInWithGoogle()

            val state = model.uiState.first { it?.notice == SignInNotice.SecondFactorRequired }
            assertEquals(SignInStep.Ready, state?.step)
            assertEquals("/app-sign-in", Url(opened.single()).encodedPath)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun aPhoneWithNoGoogleAccountSaysSoOnReady() =
        runTest {
            phone.answer = PhoneAccountSignInResult.NoAccount
            val model = viewModel()
            model.offeringGoogle()

            model.onSignInWithGoogle()

            val state = model.uiState.first { it?.notice == SignInNotice.NoGoogleAccount }
            assertEquals(SignInStep.Ready, state?.step)
            assertEquals(emptyList(), opened)
        }

    private suspend fun SignInViewModel.offeringPasskeys() = uiState.first { it?.passkeySignIn == true }

    @Test
    fun aServerThatTrustsTheAppOffersPasskeySignIn() =
        runTest {
            val model = viewModel()

            model.offeringPasskeys()

            serverMeta.value = ApiMeta(listOf(ApiMetaVersion("v1")), release = "1.0.0", appPasskeys = false)
            model.uiState.first { it?.passkeySignIn == false }
        }

    @Test
    fun passkeySignInSignsInWithNoBrowser() =
        runTest {
            val model = viewModel()
            model.offeringPasskeys()

            model.onSignInWithPasskey()

            model.uiState.first { it == null }
            assertEquals(1, passkeyPrompt.asked.size)
            assertEquals(mapOf("bearer_token" to "tok-p"), secure.secrets)
            assertEquals(emptyList(), opened)
        }

    @Test
    fun closingThePasskeyPromptReturnsToReadySilently() =
        runTest {
            val gate = CompletableDeferred<PasskeyPromptResult>()
            passkeyPrompt.gate = gate
            val model = viewModel()
            model.offeringPasskeys()

            model.onSignInWithPasskey()
            passkeyPrompt.shown.await()
            gate.complete(PasskeyPromptResult.Cancelled)

            val state = checkNotNull(model.uiState.value)
            assertEquals(SignInStep.Ready, state.step)
            assertNull(state.notice)
            assertEquals(emptyList(), opened)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun whenPasskeysCantWorkInTheAppTheMemberIsToldBeforeTheBrowserOpens() =
        runTest {
            passkeyPrompt.answer = PasskeyPromptResult.Unavailable
            val model = viewModel()
            model.offeringPasskeys()

            model.onSignInWithPasskey()

            // The dialog first, with the browser still closed.
            val told = model.uiState.first { it?.passkeyHandOff == true }
            assertEquals(SignInStep.Ready, told?.step)
            assertEquals(emptyList(), opened)

            model.onContinueInBrowser()

            model.uiState.first { it?.passkeyHandOff == false && it.notice == SignInNotice.PasskeyInBrowser }
            assertEquals("/app-sign-in", Url(opened.single()).encodedPath)
            assertEquals(emptyMap(), secure.secrets)
        }

    @Test
    fun cancellingThePasskeyHandOffLeavesTheBrowserClosed() =
        runTest {
            passkeyPrompt.answer = PasskeyPromptResult.Unavailable
            val model = viewModel()
            model.offeringPasskeys()
            model.onSignInWithPasskey()
            model.uiState.first { it?.passkeyHandOff == true }

            model.onCancelHandOff()
            model.onContinueInBrowser()

            val state = model.uiState.first { it?.passkeyHandOff == false }
            assertEquals(SignInStep.Ready, state?.step)
            assertEquals(emptyList(), opened)
        }

    @Test
    fun theBrowserSignInThePasskeyHandedOffToFinishes() =
        runTest {
            passkeyPrompt.answer = PasskeyPromptResult.Unavailable
            val model = viewModel()
            model.offeringPasskeys()
            model.onSignInWithPasskey()
            model.uiState.first { it?.passkeyHandOff == true }
            model.onContinueInBrowser()

            inbox.deliver(returnUri(Url(opened.single()).state()))

            model.uiState.first { it == null }
            assertEquals(mapOf("bearer_token" to "tok-1"), secure.secrets)
        }

    @Test
    fun aRefusedPasskeyFails() =
        runTest {
            passkeyAnswerStatus = HttpStatusCode.Unauthorized
            val model = viewModel()
            model.offeringPasskeys()

            model.onSignInWithPasskey()

            model.awaitStep(SignInStep.Failed)
            assertEquals(emptyList(), opened)
            assertEquals(emptyMap(), secure.secrets)
        }
}
