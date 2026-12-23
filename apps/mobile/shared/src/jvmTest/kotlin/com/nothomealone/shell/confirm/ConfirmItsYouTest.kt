package com.nothomealone.shell.confirm

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.PanelOverScreen
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.client.engine.mock.respond
import io.ktor.client.request.post
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import kotlin.concurrent.Volatile
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** Confirm it's you drawn by its host, over a mock server where the write needs a recent sign-in until confirmed. */
@OptIn(ExperimentalTestApi::class)
class ConfirmItsYouTest {
    private val scope = CoroutineScope(Dispatchers.Default)
    private val session =
        MutableStateFlow<SessionState>(
            SessionState.SignedIn(
                checkNotNull(ServerAddress.fromSaved("home.example")),
                SignedInMember("m1", "Anna", true),
                Family("Nowak"),
            ),
        )

    @Volatile private var confirmed = false

    @Volatile private var confirmations = 0

    private val client =
        testApiClient { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "POST /api/v1/members" -> {
                    if (confirmed) {
                        respond("made", HttpStatusCode.Created)
                    } else {
                        respond(
                            """{"type":"/problems/recent-sign-in-required","title":"Confirm","status":403}""",
                            HttpStatusCode.Forbidden,
                            problemJsonHeaders,
                        )
                    }
                }

                "GET /api/v1/account/sign-in-methods" -> {
                    respond(
                        """{"methods":[{"kind":"password"}],"secondFactors":[],"recoveryCodesLeft":0,
                           "secondFactorRequired":false,"secondStepRequired":false}""",
                        HttpStatusCode.OK,
                        headersOf("Content-Type", "application/json"),
                    )
                }

                "POST /api/v1/session/confirm" -> {
                    confirmations++
                    confirmed = true
                    respond("{}", HttpStatusCode.OK, headersOf("Content-Type", "application/json"))
                }

                else -> {
                    respond("", HttpStatusCode.NotFound)
                }
            }
        }

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String) = true
        }

    private val recentSignIn =
        RecentSignIn(SignedInApi(client, session), session, browser, NativePasskeys(PasskeyPrompt.Unavailable, MutableStateFlow(null)))

    @AfterTest
    fun cleanUp() {
        scope.cancel()
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    @Test
    fun confirmingMakesTheWriteAgain() =
        runComposeUiTest {
            setContent { NhaTheme { ConfirmItsYouHost(recentSignIn) } }
            val result =
                scope.async {
                    recentSignIn.run("/members", ConfirmedAct.ManagingMembers) {
                        client.post("https://home.example/api/v1/members").bodyAsText()
                    }
                }

            waitFor(hasText("You're managing the family's members"))
            onNode(hasSetTextAction()).performTextInput("correct horse battery staple")
            onNode(button("Confirm")).performClick()

            waitUntil(timeoutMillis = 5_000) { result.isCompleted }
            assertEquals(RecentSignInResult.Done("made"), runBlocking { result.await() })
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Confirm it's you")).fetchSemanticsNodes().isEmpty() }
        }

    @Test
    fun anEmptyPasswordIsAskedFor() =
        runComposeUiTest {
            setContent { NhaTheme { ConfirmItsYouHost(recentSignIn) } }
            val result =
                scope.async {
                    recentSignIn.run("/members", ConfirmedAct.ManagingMembers) {
                        client.post("https://home.example/api/v1/members").bodyAsText()
                    }
                }

            waitFor(hasText("Confirm it's you"))
            onNode(button("Confirm")).performClick()

            waitFor(hasText("Enter your password."))
            assertEquals(0, confirmations)
            onNode(hasContentDescription("Close")).performClick()
            waitUntil(timeoutMillis = 5_000) { result.isCompleted }
            assertEquals(RecentSignInResult.Cancelled, runBlocking { result.await() })
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Enter your password.")).fetchSemanticsNodes().isEmpty() }
        }

    @Test
    fun aMemberWithAPasswordCanUseAPasskeyToo() =
        runComposeUiTest {
            val events = mutableListOf<String>()
            var prompt by mutableStateOf(ConfirmPrompt(hasPassword = true, otherWays = true, passkey = true))
            setContent { NhaTheme { Panel(prompt, events) } }

            waitFor(hasText("Confirm it's you"))
            onNode(button("Use a passkey")).performClick()
            assertEquals(listOf("passkey"), events)

            // While the passkey prompt is open, the other ways wait.
            prompt = prompt.copy(confirming = ConfirmWay.Passkey)
            waitForIdle()
            onNode(button("Confirm")).assertIsNotEnabled()
            onNode(button("Confirm on the web instead")).assertIsNotEnabled()
            onNode(hasContentDescription("Close")).assertIsEnabled()

            prompt = prompt.copy(confirming = null, error = ConfirmError.PasskeyFailed)
            waitFor(hasText("That passkey wasn't accepted. Try again, or use another way."))
            onNode(button("Confirm")).assertIsEnabled()
        }

    @Test
    fun aMemberWithNoPasswordUsesTheirPasskeyFirst() =
        runComposeUiTest {
            val events = mutableListOf<String>()
            var prompt by mutableStateOf(ConfirmPrompt(hasPassword = false, otherWays = true, passkey = true))
            setContent { NhaTheme { Panel(prompt, events) } }

            waitFor(hasText("To do this, confirm it's you with one of your passkeys."))
            onNode(button("Use a passkey")).performClick()
            onNode(button("Continue on the web")).performClick()
            assertEquals(listOf("passkey", "web"), events)

            // With no linked sign-in, the web has nothing more to offer.
            prompt = prompt.copy(otherWays = false)
            waitForIdle()
            assertEquals(0, onAllNodes(button("Continue on the web")).fetchSemanticsNodes().size)
            onNode(button("Use a passkey")).assertIsEnabled()
        }

    @Composable
    private fun Panel(
        prompt: ConfirmPrompt,
        events: MutableList<String>,
    ) {
        val actions =
            ConfirmItsYouActions(
                onConfirm = { events += "confirm" },
                onUsePasskey = { events += "passkey" },
                onContinueOnWeb = { events += "web" },
            )
        PanelOverScreen(panel = confirmItsYouPanel(prompt, rememberTextFieldState(), actions), open = true, onGone = {})
    }
}
