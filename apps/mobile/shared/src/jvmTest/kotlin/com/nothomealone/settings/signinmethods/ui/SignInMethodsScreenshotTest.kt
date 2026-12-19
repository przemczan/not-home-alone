package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.ScrollState
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.http.Headers
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Sign-in methods in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<scene>-<light|dark>.png`:
 * the top of Anna's page (13.1), scrolled on to her passkeys and linked sign-ins (13.4) and to a family with no
 * provider (13.4, empty), the failed load (13.8), Tomek's alert (13.9), and the end of the page with few codes (13.10).
 * Anna's server trusts the app's passkeys, so her "Add passkey" stays in the app; Tomek's hands off with the arrow.
 */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsScreenshotTest {
    /** A scene's state, and the card heading it's scrolled to, at the top; null stays at the top, "" goes to the end. */
    private class Scene(
        val uiState: SignInMethodsUiState,
        val scrolledTo: String? = null,
    )

    private val refused = ApiProblemException(ApiProblem(type = "about:blank", title = "Refused", status = 500), Headers.Empty)

    private val scenes: Map<String, Scene> =
        mapOf(
            "13.1-sign-in-methods" to Scene(SignInMethodsStates.loaded()),
            "13.4-passkeys-and-linked-sign-ins" to Scene(SignInMethodsStates.loaded(), scrolledTo = "Passkeys"),
            "13.4-no-provider" to Scene(SignInMethodsStates.noProvider(), scrolledTo = "Linked sign-ins"),
            "13.8-sign-in-methods-error" to Scene(SignInMethodsUiState(methods = LoadState.Error(refused))),
            "13.9-sign-in-methods-second-step" to
                Scene(
                    SignInMethodsStates.loaded(
                        methods = SignInMethodsStates.tomek,
                        providersToLink = emptyList(),
                        banner = SecondStepBanner.AddSecondStep,
                        // His family's server is on the LAN, so "Add passkey" carries the arrow out to the web.
                        passkeysInApp = false,
                    ),
                ),
            "13.10-few-recovery-codes" to
                Scene(
                    SignInMethodsStates.loaded(methods = SignInMethodsStates.anna.copy(recoveryCodes = RecoveryCodesState.Available(2))),
                    scrolledTo = "",
                ),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        val scroll = ScrollState(0)
                        setContent {
                            NhaTheme(mode) {
                                SignInMethodsContent(
                                    uiState = scene.uiState,
                                    actions = SignInMethodsActions(),
                                    snackbar = rememberSnackbarHostState(),
                                    now = SignInMethodsStates.now,
                                    timeZone = SignInMethodsStates.timeZone,
                                    scrollState = scroll,
                                )
                            }
                        }
                        waitForIdle()
                        scene.scrolledTo?.let { scrollTo(scroll, it) }
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    /** Puts the card titled [heading] at the top of the page, where the intro was; "" scrolls to the end. */
    private fun ComposeUiTest.scrollTo(
        scroll: ScrollState,
        heading: String,
    ) {
        val distance =
            if (heading.isEmpty()) {
                scroll.maxValue.toFloat()
            } else {
                val intro = top("How you sign in, and the second step that proves it's you.")
                // The card's header pads its title 14 dp from the card's top.
                onNode(hasText(heading) and isHeading()).fetchSemanticsNode().boundsInRoot.top - CARD_TITLE_INSET - intro
            }
        runOnIdle { scroll.dispatchRawDelta(distance) }
        waitForIdle()
    }

    private fun ComposeUiTest.top(text: String): Float =
        onNode(hasText(text), useUnmergedTree = true)
            .fetchSemanticsNode()
            .boundsInRoot.top

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val CARD_TITLE_INSET = 14f
    }
}
