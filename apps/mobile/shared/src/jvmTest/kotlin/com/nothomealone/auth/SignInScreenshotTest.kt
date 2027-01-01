package com.nothomealone.auth

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppUpdateSource
import com.nothomealone.version.UpdateAppContent
import com.nothomealone.version.UpdateServerContent
import com.nothomealone.version.Versions
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The sign-in screens and the version prompts in light and dark, on a 360 × 780 dp phone, those whose key ends in
 * `text-200` at 200% text, as `screenshots/screens/<key>-<light|dark>.png`. A difference
 * in one image doesn't stop the others: the test fails at the end naming every image that changed.
 */
@OptIn(ExperimentalTestApi::class)
class SignInScreenshotTest {
    private val screens: Map<String, @Composable () -> Unit> =
        mapOf(
            "1.1-server-address" to {
                ServerAddressContent(ServerAddressUiState(typed = "home.nowak.family"), onAddressChange = {}, onContinue = {})
            },
            "1.1-server-address-from-a-link" to {
                ServerAddressContent(ServerAddressUiState("home.nowak.family", fromLink = true), onAddressChange = {}, onContinue = {})
            },
            "1.2-server-address-error" to {
                ServerAddressContent(
                    ServerAddressUiState(
                        typed = "home.nowak.fam",
                        error = ServerAddressError.Unreachable,
                        errorAddress = "home.nowak.fam",
                    ),
                    onAddressChange = {},
                    onContinue = {},
                )
            },
            "1.1-server-address-checking" to {
                ServerAddressContent(ServerAddressUiState("home.nowak.family", checking = true), onAddressChange = {}, onContinue = {})
            },
            "1.2-server-address-error-text-200" to {
                ServerAddressContent(
                    ServerAddressUiState("nowak", error = ServerAddressError.NotNotHomeAlone, errorAddress = "nowak"),
                    onAddressChange = {},
                    onContinue = {},
                )
            },
            "1.3-sign-in" to { signIn(SignInStep.Ready) },
            "1.3-sign-in-first-time" to { signIn(SignInStep.Ready, hasSignedIn = false) },
            "1.3-sign-in-google" to { signIn(SignInStep.Ready, googleAccountSignIn = true) },
            "1.3-sign-in-passkey" to { signIn(SignInStep.Ready, passkeySignIn = true, googleAccountSignIn = true) },
            "1.3-sign-in-passkey-text-200" to { signIn(SignInStep.Ready, passkeySignIn = true, googleAccountSignIn = true) },
            "1.3-sign-in-passkey-hand-off" to { signIn(SignInStep.Ready, passkeySignIn = true, passkeyHandOff = true) },
            "1.3-sign-in-passkey-in-browser" to {
                signIn(SignInStep.Ready, passkeySignIn = true, notice = SignInNotice.PasskeyInBrowser)
            },
            "1.3-sign-in-no-google-account" to {
                signIn(SignInStep.Ready, googleAccountSignIn = true, notice = SignInNotice.NoGoogleAccount)
            },
            "1.5-finishing" to { signIn(SignInStep.Finishing) },
            "1.5-finishing-text-200" to { signIn(SignInStep.Finishing) },
            "1.6-failed" to { signIn(SignInStep.Failed) },
            "1.6-failed-text-200" to { signIn(SignInStep.Failed) },
            "12.1-update-app" to { updateApp() },
            "12.1-update-app-text-200" to { updateApp() },
            "12.2-update-server" to { updateServer() },
            "12.2-update-server-text-200" to { updateServer() },
        )

    @Composable
    private fun signIn(
        step: SignInStep,
        passkeySignIn: Boolean = false,
        googleAccountSignIn: Boolean = false,
        notice: SignInNotice? = null,
        passkeyHandOff: Boolean = false,
        hasSignedIn: Boolean = true,
    ) {
        SignInContent(
            state =
                SignInUiState(
                    server = testServer,
                    release = "1.4.2",
                    step = step,
                    work = SignInWork.LinkingPhone,
                    passkeySignIn = passkeySignIn,
                    googleAccountSignIn = googleAccountSignIn,
                    notice = notice,
                    passkeyHandOff = passkeyHandOff,
                    hasSignedIn = hasSignedIn,
                ),
            actions = SignInActions(),
        )
    }

    @Composable
    private fun updateApp() =
        UpdateAppContent(
            server = testServer,
            appVersions = Versions("1.0.0", "v1"),
            serverVersions = Versions("2.0.0", "v2"),
            updateSource = AppUpdateSource.PlayStore,
            onUpdate = {},
            onChangeServer = {},
            onLeaveApp = {},
        )

    @Composable
    private fun updateServer() =
        UpdateServerContent(
            server = testServer,
            appVersions = Versions("2.0.0", "v2"),
            serverVersions = Versions("1.4.2", "v1"),
            onTryAgain = {},
            onOpenUpdates = {},
            onChangeServer = {},
            onLeaveApp = {},
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        screens.forEach { (key, screen) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { NhaTheme(mode) { WithFontScale(if (key.endsWith("text-200")) 2f else 1f) { screen() } } }
                        waitForIdle()
                        onRoot().captureRoboImage(path)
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

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
