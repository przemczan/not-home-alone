package com.nothomealone.auth

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class SignInScreenTest {
    private var signIns = 0
    private var passkeySignIns = 0
    private var googleSignIns = 0
    private var continues = 0
    private var handOffCancels = 0
    private var cancels = 0
    private var changes = 0
    private val back = SystemBack()

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(
        step: SignInStep,
        passkeySignIn: Boolean = false,
        googleAccountSignIn: Boolean = false,
        notice: SignInNotice? = null,
        passkeyHandOff: Boolean = false,
    ) {
        setContent {
            back.Provide {
                NhaTheme {
                    SignInContent(
                        state =
                            SignInUiState(
                                server = testServer,
                                release = "1.4.2",
                                step = step,
                                passkeySignIn = passkeySignIn,
                                googleAccountSignIn = googleAccountSignIn,
                                notice = notice,
                                passkeyHandOff = passkeyHandOff,
                            ),
                        onSignIn = { signIns++ },
                        onSignInWithPasskey = { passkeySignIns++ },
                        onSignInWithGoogle = { googleSignIns++ },
                        onContinueInBrowser = { continues++ },
                        onCancelHandOff = { handOffCancels++ },
                        onCancelFinishing = { cancels++ },
                        onChangeServer = { changes++ },
                    )
                }
            }
        }
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    @Test
    fun readyShowsTheServerAndOpensTheBrowser() =
        runComposeUiTest {
            show(SignInStep.Ready)

            onNode(hasText("Sign in") and isHeading()).assertIsDisplayed()
            onNode(hasText("Sign in to NotHomeAlone on your family's server.")).assertIsDisplayed()
            onNode(hasText("home.nowak.family")).assertIsDisplayed()
            onNode(hasText("NotHomeAlone 1.4.2")).assertIsDisplayed()
            onNode(
                hasText("Your browser opens the sign-in page, so your passkeys and saved passwords work as usual."),
            ).assertIsDisplayed()

            onNode(button("Sign in in your browser")).performClick()
            assertEquals(1, signIns)
            onNode(button("Change")).performClick()
            assertEquals(1, changes)
        }

    @Test
    fun readyHidesContinueWithGoogleUnlessOffered() =
        runComposeUiTest {
            show(SignInStep.Ready)

            onNode(button("Continue with Google")).assertDoesNotExist()
        }

    @Test
    fun readyOffersContinueWithGoogleAboveTheBrowser() =
        runComposeUiTest {
            show(SignInStep.Ready, googleAccountSignIn = true)

            val google = onNode(button("Continue with Google")).assertIsDisplayed()
            val browser = onNode(button("Sign in in your browser")).assertIsDisplayed()
            assertTrue(google.fetchSemanticsNode().boundsInRoot.bottom <= browser.fetchSemanticsNode().boundsInRoot.top)

            google.performClick()
            assertEquals(1, googleSignIns)
            assertEquals(0, signIns)
        }

    @Test
    fun readyHidesPasskeySignInUnlessTheServerTrustsTheApp() =
        runComposeUiTest {
            show(SignInStep.Ready)

            onNode(button("Sign in with a passkey")).assertDoesNotExist()
        }

    @Test
    fun readyOffersPasskeySignInAboveGoogleAndTheBrowser() =
        runComposeUiTest {
            show(SignInStep.Ready, passkeySignIn = true, googleAccountSignIn = true)

            val passkey = onNode(button("Sign in with a passkey")).assertIsDisplayed()
            val google = onNode(button("Continue with Google")).assertIsDisplayed()
            val browser = onNode(button("Sign in in your browser")).assertIsDisplayed()
            assertTrue(passkey.fetchSemanticsNode().boundsInRoot.bottom <= google.fetchSemanticsNode().boundsInRoot.top)
            assertTrue(google.fetchSemanticsNode().boundsInRoot.bottom <= browser.fetchSemanticsNode().boundsInRoot.top)

            passkey.performClick()
            assertEquals(1, passkeySignIns)
            assertEquals(0, googleSignIns)
            assertEquals(0, signIns)
        }

    @Test
    fun aPasskeyHandOffSaysSoBeforeTheBrowserOpens() =
        runComposeUiTest {
            show(SignInStep.Ready, passkeySignIn = true, passkeyHandOff = true)

            onNode(hasText("Your passkey couldn't be used in the app. Sign-in continues in your browser.")).assertIsDisplayed()
            assertEquals(0, continues)
            onNode(button("Continue in browser")).performClick()
            assertEquals(1, continues)
            onNode(button("Cancel")).performClick()
            assertEquals(1, handOffCancels)
        }

    @Test
    fun readyShowsThatThePasskeySignInWentOnInTheBrowser() =
        runComposeUiTest {
            show(SignInStep.Ready, passkeySignIn = true, notice = SignInNotice.PasskeyInBrowser)
            onNode(
                hasText("Passkeys can't be used in the app with this server or phone, so your browser opened. Finish signing in there."),
            ).assertIsDisplayed()
        }

    @Test
    fun readyShowsWhyGoogleDidNotSignIn() =
        runComposeUiTest {
            show(SignInStep.Ready, googleAccountSignIn = true, notice = SignInNotice.SecondFactorRequired)
            onNode(hasText("Your account needs a second step. Finish signing in in your browser.")).assertIsDisplayed()
        }

    @Test
    fun readyShowsThatThePhoneHasNoGoogleAccount() =
        runComposeUiTest {
            show(SignInStep.Ready, googleAccountSignIn = true, notice = SignInNotice.NoGoogleAccount)
            onNode(
                hasText("There's no Google account on this phone. Add one in the phone's settings, or sign in in your browser."),
            ).assertIsDisplayed()
        }

    @Test
    fun backOnReadyChangesTheServer() =
        runComposeUiTest {
            show(SignInStep.Ready)

            pressBack()

            assertEquals(1, changes)
        }

    @Test
    fun finishingNamesTheServerAndBackCancels() =
        runComposeUiTest {
            show(SignInStep.Finishing)

            onNode(hasText("Finishing sign-in…") and isHeading()).assertIsDisplayed()
            onNode(hasText("Linking this phone to home.nowak.family.")).assertIsDisplayed()
            onNode(button("Sign in in your browser")).assertDoesNotExist()

            pressBack()

            assertEquals(1, cancels)
            assertEquals(0, changes)
        }

    @Test
    fun failedOffersTryAgainAndChangeServer() =
        runComposeUiTest {
            show(SignInStep.Failed)

            onNode(hasText("Couldn't sign in") and isHeading()).assertIsDisplayed()
            onNode(hasText("Signing in took too long, or it was cancelled in the browser. Try again.")).assertIsDisplayed()
            onNode(hasText("home.nowak.family")).assertIsDisplayed()

            onNode(button("Try again")).performClick()
            assertEquals(1, signIns)
            onNode(button("Change server")).performClick()
            assertEquals(1, changes)

            pressBack()
            assertEquals(2, changes)
        }
}
