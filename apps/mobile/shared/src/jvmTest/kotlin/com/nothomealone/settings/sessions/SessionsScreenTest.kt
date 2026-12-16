package com.nothomealone.settings.sessions

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Sessions (5.6) on its content with fixed states, seen on 16 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class SessionsScreenTest {
    private val events = mutableListOf<String>()

    private val endSession = hasText("End session") and hasRole(Role.Button)
    private val endAll = hasText("End all sessions") and hasRole(Role.Button)

    /** The content as the ViewModel drives it: "End all sessions" asks, Cancel stops asking. */
    private fun ComposeUiTest.show(sessions: List<OwnSession>) {
        setContent {
            NhaTheme {
                var uiState by remember { mutableStateOf(SessionsStates.loaded(sessions)) }
                SessionsContent(
                    uiState = uiState,
                    actions =
                        SessionsActions(
                            onEndSession = { events += "end ${it.id}" },
                            onEndAllSessions = {
                                events += "end all?"
                                uiState = uiState.copy(confirmingEndAll = true)
                            },
                            onEndAllConfirmed = {
                                events += "end all"
                                uiState = uiState.copy(confirmingEndAll = false, endingAll = true)
                            },
                            onEndAllDismissed = {
                                events += "cancel"
                                uiState = uiState.copy(confirmingEndAll = false)
                            },
                        ),
                    snackbar = rememberSnackbarHostState(),
                    now = SessionsStates.now,
                    timeZone = SessionsStates.timeZone,
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.top(matcher: SemanticsMatcher): Float =
        onNode(matcher, useUnmergedTree = true)
            .fetchSemanticsNode()
            .boundsInRoot.top

    @Test
    fun eachDeviceIsNamedAndSaysWhenItWasUsed() =
        runComposeUiTest {
            show(SessionsStates.anna)

            listOf(
                "NotHomeAlone app on Pixel 8",
                "Android 16 · signed in 12 December",
                "This device",
                "Last used now",
                "Firefox on Windows",
                "Last used 14 December, 21:10",
                "212.77.98.9",
                "NotHomeAlone app on Galaxy Tab S9",
                "Android 15 · last used 13 December, 18:02",
            ).forEach { onNode(hasText(it), useUnmergedTree = true).assertExists() }
            assertTrue(top(hasText("NotHomeAlone app on Pixel 8")) < top(hasText("Firefox on Windows")))
            assertTrue(top(hasText("Firefox on Windows")) < top(hasText("NotHomeAlone app on Galaxy Tab S9")))
        }

    @Test
    fun aSharedDeviceSaysSoAndALastYearsDateHasItsYear() =
        runComposeUiTest {
            show(listOf(SessionsStates.thisPhone, SessionsStates.library))

            onNode(hasText("Safari on macOS"), useUnmergedTree = true).assertExists()
            onNode(hasText("Shared device"), useUnmergedTree = true).assertExists()
            onNode(hasText("Last used 31 December 2025, 16:40"), useUnmergedTree = true).assertExists()
        }

    @Test
    fun thisPhoneHasNoEndSession() =
        runComposeUiTest {
            show(SessionsStates.anna)

            val buttons = onAllNodes(endSession).fetchSemanticsNodes()
            assertEquals(2, buttons.size)
            // Each below this phone's card, on the cards of the laptop and the tablet.
            assertTrue(buttons.all { it.boundsInRoot.top > top(hasText("Firefox on Windows")) })

            onAllNodes(endSession)[0].performClick()

            assertEquals(listOf("end ${SessionsStates.laptop.id}"), events)
        }

    @Test
    fun endingAllAsksInADialogFirst() =
        runComposeUiTest {
            show(SessionsStates.anna)

            onNode(endAll).performClick()
            waitFor(hasText("Sign out everywhere?"))
            onNode(
                hasText("Every device you're signed in on is signed out, this one too. You sign in again here afterwards."),
                useUnmergedTree = true,
            ).assertExists()
            assertEquals(listOf("end all?"), events)

            onNode(hasText("Sign out everywhere") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("end all?", "end all"), events)
            onNode(hasText("Sign out everywhere?")).assertDoesNotExist()
        }

    @Test
    fun cancellingTheDialogEndsNothing() =
        runComposeUiTest {
            show(SessionsStates.anna)

            onNode(endAll).performClick()
            waitFor(hasText("Sign out everywhere?"))
            onNode(hasText("Cancel") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf("end all?", "cancel"), events)
            onNode(hasText("Sign out everywhere?")).assertDoesNotExist()
        }
}
