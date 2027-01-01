package com.nothomealone.auth

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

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
        work: SignInWork = SignInWork.SigningIn,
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
                                work = work,
                                passkeySignIn = passkeySignIn,
                                googleAccountSignIn = googleAccountSignIn,
                                notice = notice,
                                passkeyHandOff = passkeyHandOff,
                            ),
                        actions =
                            SignInActions(
                                onSignIn = { signIns++ },
                                onSignInWithPasskey = { passkeySignIns++ },
                                onSignInWithGoogle = { googleSignIns++ },
                                onContinueInBrowser = { continues++ },
                                onCancelHandOff = { handOffCancels++ },
                                onCancelFinishing = { cancels++ },
                                onChangeServer = { changes++ },
                            ),
                    )
                }
            }
        }
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    private val serverRow = hasText("Tap to change it") and hasText("home.nowak.family") and hasRole(Role.Button)
    private val cross = hasContentDescription("Close") and hasRole(Role.Button)

    @Test
    fun withOnlyTheBrowserItIsTheMainButtonAndTheServersRowChangesIt() =
        runComposeUiTest {
            show(SignInStep.Ready)

            onNode(hasText("Sign in") and isHeading()).assertIsDisplayed()
            onNode(button("Continue with Google")).assertDoesNotExist()
            onNode(button("Sign in with a passkey")).assertDoesNotExist()
            onNode(button("Continue in your browser")).performClick()
            assertEquals(1, signIns)

            onNode(serverRow and hasText("1.4.2")).performClick()
            assertEquals(1, changes)
        }

    @Test
    fun withAPasskeyTheOtherWaysAreAboveIt() =
        runComposeUiTest {
            show(SignInStep.Ready, passkeySignIn = true, googleAccountSignIn = true)

            val ways = listOf("Continue with Google", "Use a password in the browser", "Sign in with a passkey").map { onNode(button(it)) }
            val tops = ways.map { it.fetchSemanticsNode().boundsInRoot.top }
            assertEquals(tops.sorted(), tops)
            ways.forEach { it.performClick() }

            assertEquals(listOf(1, 1, 1), listOf(googleSignIns, signIns, passkeySignIns))
        }

    @Test
    fun aPasskeyHandOffSaysSoBeforeTheBrowserOpens() =
        runComposeUiTest {
            show(SignInStep.Ready, passkeySignIn = true, passkeyHandOff = true)

            onNode(hasText("Your passkey couldn't be used in the app. Sign-in continues in your browser.")).assertIsDisplayed()
            assertEquals(0, continues)
            onNode(button("Continue in browser")).performClick()
            assertEquals(1, continues)
            onNode(cross).performClick()
            pressBack()
            assertEquals(2, handOffCancels)
            assertEquals(0, changes)
        }

    @Test
    fun eachNoticeSaysWhatHappened() {
        mapOf(
            SignInNotice.PasskeyInBrowser to "Passkeys can't be used in the app with this server or phone, so your browser opened.",
            SignInNotice.SecondFactorRequired to "Your account needs a second step, which your browser asks for.",
            SignInNotice.NoGoogleAccount to "Add one in the phone's settings, or sign in another way.",
        ).forEach { (notice, text) ->
            runComposeUiTest {
                show(SignInStep.Ready, googleAccountSignIn = true, notice = notice)
                onNode(hasText(text)).assertIsDisplayed()
            }
        }
    }

    @Test
    fun backOnReadyChangesTheServer() =
        runComposeUiTest {
            show(SignInStep.Ready)

            pressBack()

            assertEquals(1, changes)
        }

    private fun step(
        title: String,
        state: String,
    ) = hasText(title) and hasStateDescription(state)

    @Test
    fun finishingMarksEachStepAndTheCrossAndBackCancel() =
        runComposeUiTest {
            show(SignInStep.Finishing, work = SignInWork.LinkingPhone)

            onNode(step("Sign in", "Done")).assertIsDisplayed()
            onNode(step("Link this phone", "Running") and hasText("home.nowak.family")).assertIsDisplayed()
            onNode(step("Get your family's things", "Not started")).assertIsDisplayed()

            onNode(cross).performClick()
            pressBack()

            assertEquals(2, cancels)
            assertEquals(0, changes)
        }

    @Test
    fun failedOffersTryAgainAndAnotherServer() =
        runComposeUiTest {
            show(SignInStep.Failed)

            onNode(hasText("That didn't work") and isHeading()).assertIsDisplayed()
            onNode(button("Try again")).performClick()
            assertEquals(1, signIns)
            onNode(button("Change the server")).performClick()
            pressBack()
            assertEquals(2, changes)
        }
}
