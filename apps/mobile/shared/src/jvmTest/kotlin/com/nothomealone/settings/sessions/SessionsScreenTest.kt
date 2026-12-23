package com.nothomealone.settings.sessions

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** Signed-in devices on its content with fixed states, seen on 16 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class SessionsScreenTest {
    private val events = mutableListOf<String>()
    private var uiState by mutableStateOf(SessionsStates.loaded(SessionsStates.anna))

    private val actions =
        SessionsActions(
            onEndSession = { events += "end ${it.id}" },
            onSignOut = { uiState = uiState.copy(signOut = SignOutQuestion(unsentChanges = 0)) },
            onConfirmSignOut = { events += "sign out" },
            onEndAllSessions = { uiState = uiState.copy(confirmingEndAll = true) },
            onEndAllConfirmed = { events += "end all" },
            onEndAllDismissed = { uiState = uiState.copy(confirmingEndAll = false) },
        )

    private fun ComposeUiTest.show(sessions: List<OwnSession>) {
        uiState = SessionsStates.loaded(sessions)
        setContent { NhaTheme { SessionsContent(uiState, actions, rememberSnackbarHostState(), SessionsStates.clock) } }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.waitUntilGone(matcher: SemanticsMatcher) =
        waitUntil(timeoutMillis = 5_000) { onAllNodes(matcher).fetchSemanticsNodes().isEmpty() }

    @Test
    fun eachDeviceIsNamedAndSaysWhenItWasUsed() =
        runComposeUiTest {
            show(listOf(SessionsStates.thisPhone, SessionsStates.laptop, SessionsStates.library))

            onNode(hasText("3 devices")).assertExists()
            listOf(
                "The app on Pixel 8" to "Signed in 12 December",
                "Firefox on Windows" to "Used 14 December",
                "Safari on macOS" to "Shared device · used 31 December 2025",
            ).forEach { (name, about) -> onNode(button(name) and hasText(about)).assertExists() }
        }

    @Test
    fun anotherDeviceIsSignedOutAtOnce() =
        runComposeUiTest {
            show(SessionsStates.anna)

            clickOnUiThread(button("Firefox on Windows"))
            waitFor(button("Sign it out"))
            onNode(hasText("Signed in 2 November. It ends by itself if it isn't used by 13 January 2027.", substring = true)).assertExists()
            onNode(hasText("Used 14 December at 21:10")).assertExists()
            onNode(hasText("From the address 212.77.98.9")).assertExists()
            clickOnUiThread(button("Sign it out"))

            assertEquals(listOf("end ${SessionsStates.laptop.id}"), events)
        }

    @Test
    fun thisPhoneAsksBeforeItSignsOut() =
        runComposeUiTest {
            show(SessionsStates.anna)

            clickOnUiThread(button("The app on Pixel 8"))
            waitFor(hasText("Sign out on this phone?"))
            assertEquals(emptyList(), events)
            clickOnUiThread(button("Sign out"))

            assertEquals(listOf("sign out"), events)
        }

    @Test
    fun signingOutEverywhereIsInTheOptionsAndAsksFirst() =
        runComposeUiTest {
            show(SessionsStates.anna)

            clickOnUiThread(hasContentDescription("More options"))
            waitFor(button("Sign out everywhere"))
            clickOnUiThread(button("Sign out everywhere"))
            waitFor(hasText("All 3 devices are signed out, this phone too. You sign in again here afterwards."))
            assertEquals(emptyList(), events)
            clickOnUiThread(button("Sign out everywhere"))
            assertEquals(listOf("end all"), events)

            clickOnUiThread(hasContentDescription("Close"))
            waitUntilGone(hasText("Sign out everywhere?"))
        }

    @Test
    fun aDeviceIsFoundByItsName() =
        runComposeUiTest {
            show(SessionsStates.anna)

            onNode(hasSetTextAction()).performTextInput("fire")
            waitFor(button("Firefox on Windows"))
            clickOnUiThread(button("Firefox on Windows"))

            waitFor(button("Sign it out"))
        }
}
